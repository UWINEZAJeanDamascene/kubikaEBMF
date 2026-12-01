import type { PosDeviceBinding } from "@/services/posAuthService";
import {
  getSecureOfflineValue,
  saveSecureOfflineValue,
} from "@/app/pages/sales-legacy/posOfflineQueueStore";

interface StoredRestaurantOfflineValue<T> {
  version: 1;
  registerCode: string;
  savedAt: string;
  value: T;
}

export interface RestaurantOfflineValue<T> {
  savedAt: string;
  value: T;
}

function storageContext(binding: PosDeviceBinding, key: string) {
  return deviceStorageContext(
    binding.companyId,
    String(binding.deviceId || "").trim(),
    String(binding.register.code || "").trim(),
    key,
  );
}

function deviceStorageContext(companyIdValue: string, deviceIdValue: string, scopeValue: string, key: string) {
  const companyId = String(companyIdValue || "").trim();
  const deviceId = String(deviceIdValue || "").trim();
  const registerCode = String(scopeValue || "").trim();
  const cacheKey = String(key || "").trim();
  if (!companyId || !deviceId || !registerCode || !cacheKey) {
    throw new Error("A company, device, scope, and cache key are required for Restaurant offline data.");
  }
  if (!/^[a-zA-Z0-9._:%-]{1,120}$/.test(cacheKey)) {
    throw new Error("The Restaurant offline cache key is invalid.");
  }
  return {
    companyId,
    deviceId,
    registerCode,
    storageKey: `restaurant:${registerCode}:${cacheKey}`,
  };
}

export async function saveRestaurantOfflineValue<T>(
  binding: PosDeviceBinding,
  key: string,
  value: T,
): Promise<void> {
  const context = storageContext(binding, key);
  await saveRestaurantDeviceOfflineValue(
    context.companyId,
    context.deviceId,
    context.registerCode,
    key,
    value,
  );
}

export async function saveRestaurantDeviceOfflineValue<T>(
  companyId: string,
  deviceId: string,
  scope: string,
  key: string,
  value: T,
): Promise<void> {
  const context = deviceStorageContext(companyId, deviceId, scope, key);
  const record: StoredRestaurantOfflineValue<T> = {
    version: 1,
    registerCode: context.registerCode,
    savedAt: new Date().toISOString(),
    value,
  };
  await saveSecureOfflineValue(context.companyId, context.deviceId, context.storageKey, record);
}

export async function getRestaurantOfflineValue<T>(
  binding: PosDeviceBinding,
  key: string,
): Promise<RestaurantOfflineValue<T> | null> {
  const context = storageContext(binding, key);
  return getRestaurantDeviceOfflineValue<T>(
    context.companyId,
    context.deviceId,
    context.registerCode,
    key,
  );
}

export async function getRestaurantDeviceOfflineValue<T>(
  companyId: string,
  deviceId: string,
  scope: string,
  key: string,
): Promise<RestaurantOfflineValue<T> | null> {
  const context = deviceStorageContext(companyId, deviceId, scope, key);
  const record = await getSecureOfflineValue<StoredRestaurantOfflineValue<T>>(
    context.companyId,
    context.deviceId,
    context.storageKey,
  );
  if (!record) return null;
  if (record.version !== 1 || record.registerCode !== context.registerCode
    || !Number.isFinite(Date.parse(record.savedAt))) {
    throw new Error("Saved Restaurant offline data is invalid or belongs to a different register.");
  }
  return { savedAt: record.savedAt, value: record.value };
}
