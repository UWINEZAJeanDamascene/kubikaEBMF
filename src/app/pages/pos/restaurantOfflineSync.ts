import {
  cancelRestaurantOfflineOperations,
  pushPosOfflineOperations,
  type PosDeviceBinding,
} from "@/services/posAuthService";
import {
  getPosDeviceSigningPrivateKey,
  listOfflinePosOperations,
  listOfflinePosSales,
  updateOfflinePosSale,
  type OfflinePosSale,
} from "@/app/pages/sales-legacy/posOfflineQueueStore";
import { signPosSyncOperation } from "@/app/pages/sales-legacy/posSyncOperationContract";

export type RestaurantOfflineSyncOutcome = "empty" | "blocked" | "waiting" | "synced" | "retry" | "review";

function operationResource(sale: OfflinePosSale): string | null {
  const command = String(sale.requestData.command || "").toUpperCase();
  const data = sale.requestData.data as Record<string, unknown> | undefined;
  if (["OPEN_ORDER", "ADD_ITEMS", "SEND_ROUND", "SET_COURSE_HOLD", "TRANSFER_ORDER", "MERGE_ORDERS", "VOID_SENT_ITEM", "COMP_SENT_ITEM", "SETTLE_CASH"].includes(command)) {
    const id = data?.orderId || data?.offlineOrderId;
    return typeof id === "string" && id ? `order:${id}` : null;
  }
  if (["CREATE_RESERVATION", "CANCEL_RESERVATION"].includes(command)) {
    const id = data?.offlineReservationId || data?.reservationId;
    return typeof id === "string" && id ? `reservation:${id}` : null;
  }
  return null;
}

export async function cancelRestaurantOfflineConflict(
  binding: PosDeviceBinding,
  sessionToken: string,
  failedSale: OfflinePosSale,
  reason: string,
  cashReconciled: boolean,
): Promise<string[]> {
  const deviceId = String(binding.deviceId || "");
  if (!deviceId) throw new Error("The enrolled POS device identity is unavailable.");
  const resource = operationResource(failedSale);
  if (!resource) throw new Error("This Restaurant operation cannot be safely grouped for cancellation.");
  const sales = (await listOfflinePosSales(binding.companyId))
    .filter((sale) => sale.companyId === binding.companyId
      && sale.deviceId === deviceId
      && sale.registerId === binding.register.id
      && sale.status !== "synced"
      && Number(sale.sequence || 0) >= Number(failedSale.sequence || 0)
      && operationResource(sale) === resource)
    .sort((left, right) => Number(left.sequence || 0) - Number(right.sequence || 0));
  if (sales[0]?.operationId !== failedSale.operationId) {
    throw new Error("The failed operation is not the first selected action in its local sequence.");
  }
  const savedOperations = await listOfflinePosOperations(binding.companyId);
  const signingKey = await getPosDeviceSigningPrivateKey(binding.companyId, deviceId);
  const signedOperations = await Promise.all(sales.map(async (sale) => {
    const saved = savedOperations.find((operation) => operation.operationId === (sale.operationId || sale.id));
    if (!saved) throw new Error(`The saved Restaurant command ${sale.operationId || sale.id} is missing from this device’s outbox.`);
    const {
      state: _state,
      lastError: _lastError,
      signature: _signature,
      ...unsignedOperation
    } = saved;
    return signPosSyncOperation(unsignedOperation, signingKey);
  }));
  const result = await cancelRestaurantOfflineOperations(
    binding,
    sessionToken,
    signedOperations,
    reason,
    cashReconciled,
  );
  const cancelledIds = new Set(result.cancelledOperationIds);
  await Promise.all(sales
    .filter((sale) => cancelledIds.has(String(sale.operationId || sale.id)))
    .map((sale) => updateOfflinePosSale({ ...sale, status: "synced", lastError: undefined })));
  return [...cancelledIds];
}

export async function syncNextRestaurantOfflineOperation(
  binding: PosDeviceBinding,
  sessionToken: string,
): Promise<{
  outcome: RestaurantOfflineSyncOutcome;
  message?: string;
  command?: string;
  orderId?: string;
}> {
  const deviceId = String(binding.deviceId || "");
  if (!deviceId) throw new Error("The enrolled POS device identity is unavailable.");
  const sales = await listOfflinePosSales(binding.companyId);
  const deviceQueue = sales
    .filter((sale) => sale.companyId === binding.companyId
      && sale.deviceId === deviceId
      && sale.registerId === binding.register.id
      && sale.status !== "synced")
    .sort((left, right) => Number(left.sequence || 0) - Number(right.sequence || 0));
  const firstOutstanding = deviceQueue[0];
  if (!firstOutstanding) return { outcome: "empty" };
  if (firstOutstanding.kind !== "restaurant") return { outcome: "blocked" };
  if (firstOutstanding.status === "review" || firstOutstanding.status === "failed") {
    return { outcome: "review", message: firstOutstanding.lastError };
  }
  if (firstOutstanding.nextRetryAt && Date.parse(firstOutstanding.nextRetryAt) > Date.now()) {
    return { outcome: "waiting", message: firstOutstanding.lastError };
  }
  const savedOperation = (await listOfflinePosOperations(binding.companyId))
    .find((operation) => operation.operationId === (firstOutstanding.operationId || firstOutstanding.id));
  if (!savedOperation) throw new Error("The saved Restaurant command is missing from this device’s outbox.");
  const {
    state: _state,
    lastError: _lastError,
    signature: _signature,
    ...unsignedOperation
  } = savedOperation;
  const signingKey = await getPosDeviceSigningPrivateKey(binding.companyId, deviceId);
  const signedOperation = await signPosSyncOperation(unsignedOperation, signingKey);
  const push = await pushPosOfflineOperations(binding, sessionToken, [signedOperation]);
  const result = push.results.find((entry) => entry.operationId === signedOperation.operationId);
  if (!result) throw new Error("The server did not return a result for the queued Restaurant command.");
  const synced = result.status === "synced";
  const retryable = result.status === "retry_wait" || result.status === "processing";
  const updated: OfflinePosSale = {
    ...firstOutstanding,
    status: synced ? "synced" : retryable ? "queued" : "review",
    nextRetryAt: retryable ? new Date(Date.now() + 5_000).toISOString() : undefined,
    lastError: synced ? undefined : result.error?.message
      || "The Restaurant command needs review before later operations can sync.",
  };
  await updateOfflinePosSale(updated);
  const command = String(firstOutstanding.requestData.command || "");
  const data = firstOutstanding.requestData.data;
  const orderId = data?.orderId || data?.offlineOrderId;
  return {
    outcome: synced ? "synced" : retryable ? "retry" : "review",
    ...(updated.lastError ? { message: updated.lastError } : {}),
    command,
    ...(typeof orderId === "string" ? { orderId } : {}),
  };
}

