import { useState, useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/app/components/ui/dialog";
import { Label } from "@/app/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/app/components/ui/select";
import { Badge } from "@/app/components/ui/badge";
import { Loader2, Package, TrendingUp, TrendingDown, AlertTriangle } from "lucide-react";
import { stockApi, productsApi, stockBatchApi, warehousesApi, type StockBatch } from "@/lib/api";
import { TRANSACTIONAL_STALE_TIME } from "@/lib/hooks/useListQuery";
import { toast } from "sonner";

interface Product {
  _id: string;
  name: string;
  sku: string;
  currentStock?: number;
  unitCost?: number;
  trackingType?: string;
  trackBatch?: boolean;
}

interface Warehouse {
  _id: string;
  name: string;
}

interface StockAdjustmentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
  preselectedProductId?: string;
}

const adjustmentReasons = [
  { value: "damage", label: "Damage", color: "red" },
  { value: "loss", label: "Loss", color: "red" },
  { value: "theft", label: "Theft", color: "red" },
  { value: "expired", label: "Expired", color: "orange" },
  { value: "correction", label: "Stock Correction", color: "blue" },
  { value: "transfer", label: "Transfer", color: "green" },
];

export function StockAdjustmentDialog({
  open,
  onOpenChange,
  onSuccess,
  preselectedProductId,
}: StockAdjustmentDialogProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const [form, setForm] = useState({
    product: preselectedProductId || "",
    warehouse: "",
    batchId: "",
    type: "in" as "in" | "out",
    quantity: "",
    unitCost: "",
    reason: "correction",
    referenceNumber: "",
    notes: "",
  });

  const productsQuery = useQuery({
    queryKey: ["products", "adjustment-picker"],
    queryFn: async ({ signal }): Promise<Product[]> => {
      const response: any = await productsApi.getAll({ limit: 1000 }, signal);
      if (!response.success) throw new Error(t("stockAdjustment.productsLoadFailed"));
      return response.data?.data || response.data || [];
    },
    enabled: open,
    // An adjustment changes stock immediately, so the source quantities must
    // be revalidated rather than served from a browse-cache entry.
    staleTime: TRANSACTIONAL_STALE_TIME,
  });
  const products = productsQuery.data ?? [];

  const warehousesQuery = useQuery({
    queryKey: ["warehouses", "adjustment-picker"],
    queryFn: async ({ signal }): Promise<Warehouse[]> => {
      const response: any = await warehousesApi.getAll(undefined, signal);
      if (!response.success) throw new Error(t("stockAdjustment.warehousesLoadFailed"));
      return response.data || [];
    },
    enabled: open,
    staleTime: 5 * 60 * 1000,
  });
  const warehouses = warehousesQuery.data ?? [];
  const fetchingData = productsQuery.isPending || warehousesQuery.isPending;
  const selectedProduct = products.find((p) => p._id === form.product);
  const requiresBatch = selectedProduct?.trackingType === "batch" || selectedProduct?.trackBatch === true;
  const batchesQuery = useQuery({
    queryKey: ["stock-batches", "adjustment", form.product, form.warehouse],
    queryFn: async (): Promise<StockBatch[]> => {
      const response = await stockBatchApi.getAll({
        product: form.product,
        warehouse: form.warehouse,
        limit: 100,
      });
      if (!response.success) throw new Error(t("stockAdjustment.batchesLoadFailed"));
      return response.data || [];
    },
    enabled: open && requiresBatch && Boolean(form.product && form.warehouse),
    staleTime: TRANSACTIONAL_STALE_TIME,
  });
  const batches = (batchesQuery.data || []).filter((batch) => (
    Number(batch.qtyOnHand || 0) > Number(batch.reservedQuantity || 0)
    && (form.type === "out" || (!batch.isQuarantined && batch.recallStatus === "active" && (!batch.expiryDate || Date.parse(batch.expiryDate) > Date.now())))
    && (form.reason !== "expired" || Boolean(batch.expiryDate && Date.parse(batch.expiryDate) <= Date.now()))
  ));

  useEffect(() => {
    if (open && !form.warehouse && warehouses.length) {
      setForm((prev) => ({ ...prev, warehouse: warehouses[0]._id }));
    }
  }, [open, form.warehouse, warehouses]);

  const adjustmentMutation = useMutation({
    mutationFn: async (input: { product: string; warehouse?: string; batchId?: string; quantity: number; type: "in" | "out"; reason: string; referenceNumber: string; notes?: string }) => {
      const response = await stockApi.adjustStock({ ...input, reason: input.reason as any });
      if (!response.success) throw new Error(t("stockAdjustment.error"));
      return response;
    },
    onMutate: async (input) => {
      await Promise.all([
        queryClient.cancelQueries({ queryKey: ["products"] }),
        queryClient.cancelQueries({ queryKey: ["stock"] }),
      ]);
      const previousProducts = queryClient.getQueriesData({ queryKey: ["products"] });
      const previousStock = queryClient.getQueriesData({ queryKey: ["stock"] });
      const delta = input.type === "in" ? input.quantity : -input.quantity;
      const applyDelta = (value: any): any => {
        const updateRows = (rows: any[]) => rows.map((row) => {
          if (row?._id !== input.product) return row;
          const currentStock = Number(row.currentStock || 0) + delta;
          const reservedQuantity = Number(row.reservedQuantity || 0);
          return { ...row, currentStock, availableQuantity: Math.max(0, currentStock - reservedQuantity) };
        });
        if (Array.isArray(value)) return updateRows(value);
        if (Array.isArray(value?.items)) return { ...value, items: updateRows(value.items) };
        if (Array.isArray(value?.data)) return { ...value, data: updateRows(value.data) };
        return value;
      };
      queryClient.setQueriesData({ queryKey: ["products"] }, applyDelta);
      queryClient.setQueriesData({ queryKey: ["stock"] }, applyDelta);
      return { previousProducts, previousStock };
    },
    onError: (_error: Error, _input, context) => {
      context?.previousProducts.forEach(([key, value]) => queryClient.setQueryData(key, value));
      context?.previousStock.forEach(([key, value]) => queryClient.setQueryData(key, value));
      toast.error(t("stockAdjustment.error", "Failed to adjust stock"));
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["products"] }),
        queryClient.invalidateQueries({ queryKey: ["stock"] }),
      ]);
    },
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!form.product || !form.quantity || !form.reason || !form.referenceNumber.trim()
      || (requiresBatch && !form.batchId)) {
      toast.error(t("stockAdjustment.validationError", "Please fill in all required fields"));
      return;
    }

    const quantity = parseFloat(form.quantity);
    if (isNaN(quantity) || quantity <= 0) {
      toast.error(t("stockAdjustment.invalidQuantity", "Please enter a valid quantity greater than 0"));
      return;
    }

    // Determine type based on reason or explicit selection
    const type = form.type;

    try {
      await adjustmentMutation.mutateAsync({
        product: form.product,
        warehouse: form.warehouse || undefined,
        ...(form.batchId ? { batchId: form.batchId } : {}),
        quantity,
        type,
        reason: form.reason as any,
        referenceNumber: form.referenceNumber.trim(),
        notes: form.notes || undefined,
      });
      toast.success(t("stockAdjustment.success", "Stock adjusted successfully"));
      setForm({ product: "", warehouse: warehouses[0]?._id || "", batchId: "", type: "in", quantity: "", unitCost: "", reason: "correction", referenceNumber: "", notes: "" });
      onOpenChange(false);
      onSuccess?.();
    } catch {
      // onError already restores the optimistic cache and shows feedback.
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg dark:bg-slate-900 dark:border-slate-700">
        <DialogHeader>
          <DialogTitle className="dark:text-white flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-500" />
            {t("stockAdjustment.title", "Stock Adjustment")}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Product Selection */}
          <div className="space-y-2">
            <Label htmlFor="product" className="dark:text-slate-200">
              {t("stockAdjustment.product", "Product")}
              <span className="text-red-500 ml-1">*</span>
            </Label>
            <Select
              value={form.product}
              onValueChange={(value) =>
                setForm({ ...form, product: value, batchId: "", unitCost: products.find((product) => product._id === value)?.unitCost?.toString() || "" })
              }
              disabled={!!preselectedProductId || fetchingData}
            >
              <SelectTrigger className="dark:bg-slate-800 dark:border-slate-600 dark:text-white">
                <SelectValue
                  placeholder={
                    fetchingData
                      ? t("common.loading", "Loading...")
                      : t("stockAdjustment.selectProduct", "Select product")
                  }
                />
              </SelectTrigger>
              <SelectContent className="dark:bg-slate-800 dark:border-slate-600 max-h-60">
                {products.map((product) => (
                  <SelectItem
                    key={product._id}
                    value={product._id}
                    className="dark:text-slate-200"
                  >
                    <div className="flex items-center gap-2">
                      <Package className="h-4 w-4 text-blue-500" />
                      <span className="font-medium">{product.name}</span>
                      <span className="text-muted-foreground text-xs">({product.sku})</span>
                      {product.currentStock !== undefined && (
                        <Badge variant="secondary" className="text-xs ml-2">
                          {t("stockAdjustment.stockBadge", { count: product.currentStock })}
                        </Badge>
                      )}
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Warehouse Selection */}
          {warehouses.length > 0 && (
            <div className="space-y-2">
              <Label htmlFor="warehouse" className="dark:text-slate-200">
                {t("stockAdjustment.warehouse", "Warehouse")}
              </Label>
              <Select
                value={form.warehouse}
                onValueChange={(value) => setForm({ ...form, warehouse: value, batchId: "" })}
              >
                <SelectTrigger className="dark:bg-slate-800 dark:border-slate-600 dark:text-white">
                  <SelectValue placeholder={t("stockAdjustment.selectWarehouse", "Select warehouse")} />
                </SelectTrigger>
                <SelectContent className="dark:bg-slate-800 dark:border-slate-600">
                  {warehouses.map((warehouse) => (
                    <SelectItem
                      key={warehouse._id}
                      value={warehouse._id}
                      className="dark:text-slate-200"
                    >
                      {warehouse.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Adjustment Type */}
          <div className="space-y-2">
            <Label className="dark:text-slate-200">
              {t("stockAdjustment.type", "Adjustment Type")}
              <span className="text-red-500 ml-1">*</span>
            </Label>
            <div className="flex gap-4">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="type"
                  value="in"
                  checked={form.type === "in"}
                  onChange={() => setForm({ ...form, type: "in" })}
                  className="w-4 h-4"
                />
                <span className="flex items-center gap-1 text-green-600 dark:text-green-400">
                  <TrendingUp className="h-4 w-4" />
                  {t("stockAdjustment.stockIn", "Stock In")}
                </span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="type"
                  value="out"
                  checked={form.type === "out"}
                  onChange={() => setForm({ ...form, type: "out" })}
                  className="w-4 h-4"
                />
                <span className="flex items-center gap-1 text-red-600 dark:text-red-400">
                  <TrendingDown className="h-4 w-4" />
                  {t("stockAdjustment.stockOut", "Stock Out")}
                </span>
              </label>
            </div>
          </div>

          {requiresBatch && (
            <div className="space-y-2">
              <Label htmlFor="adjustment-batch" className="dark:text-slate-200">
                {t("stockAdjustment.batch")}<span className="ml-1 text-red-500">*</span>
              </Label>
              <Select value={form.batchId} onValueChange={(batchId) => setForm({ ...form, batchId })}>
                <SelectTrigger id="adjustment-batch" className="dark:bg-slate-800 dark:border-slate-600 dark:text-white">
                  <SelectValue placeholder={batchesQuery.isPending ? t("stockAdjustment.loadingBatches") : t("stockAdjustment.selectBatch")} />
                </SelectTrigger>
                <SelectContent className="dark:bg-slate-800 dark:border-slate-600">
                  {batches.map((batch) => (
                    <SelectItem key={batch._id} value={batch._id} className="dark:text-slate-200">
                      {batch.batchNo} · {t("stockAdjustment.batchOnHand", { quantity: batch.qtyOnHand })}
                      {batch.expiryDate ? ` · ${t("stockAdjustment.batchExpires", { date: new Date(batch.expiryDate).toLocaleDateString() })}` : ""}
                      {batch.isQuarantined ? ` · ${t("stockAdjustment.quarantined")}` : ""}
                      {batch.recallStatus === "recalled" ? ` · ${t("stockAdjustment.recalled")}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {batchesQuery.isError && <p role="alert" className="text-sm text-destructive">{batchesQuery.error.message}</p>}
              {!batchesQuery.isPending && !batchesQuery.isError && batches.length === 0 && (
                <p className="text-sm text-muted-foreground">
                  {form.reason === "expired" ? t("stockAdjustment.noExpiredBatches") : t("stockAdjustment.noAvailableBatches")}
                </p>
              )}
              <p className="text-xs text-muted-foreground">{t("stockAdjustment.batchAdjustmentHelp")}</p>
            </div>
          )}

          {/* Quantity */}
          <div className="space-y-2">
            <Label htmlFor="quantity" className="dark:text-slate-200">
              {t("stockAdjustment.quantity", "Quantity")}
              <span className="text-red-500 ml-1">*</span>
            </Label>
            <Input
              id="quantity"
              type="number"
              step="0.01"
              min="0.01"
              placeholder={t("stockAdjustment.enterQuantity", "Enter quantity")}
              value={form.quantity}
              onChange={(e) => setForm({ ...form, quantity: e.target.value })}
              className="dark:bg-slate-800 dark:text-white dark:border-slate-600"
              required
            />
          </div>

          {/* Reason */}
          <div className="space-y-2">
            <Label htmlFor="reason" className="dark:text-slate-200">
              {t("stockAdjustment.reason", "Reason")}
              <span className="text-red-500 ml-1">*</span>
            </Label>
            <Select
              value={form.reason}
              onValueChange={(value) => setForm({ ...form, reason: value, batchId: "" })}
            >
              <SelectTrigger className="dark:bg-slate-800 dark:border-slate-600 dark:text-white">
                <SelectValue placeholder={t("stockAdjustment.selectReason", "Select reason")} />
              </SelectTrigger>
              <SelectContent className="dark:bg-slate-800 dark:border-slate-600">
                {adjustmentReasons.map((reason) => (
                  <SelectItem
                    key={reason.value}
                    value={reason.value}
                    className="dark:text-slate-200"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2 h-2 rounded-full bg-${reason.color}-500`}
                      />
                      {t(`stockAdjustment.reasons.${reason.value}`, reason.label)}
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Notes */}
          <div className="space-y-2">
            <Label htmlFor="referenceNumber" className="dark:text-slate-200">
              {t("stockAdjustment.sourceReference")}<span className="text-red-500 ml-1">*</span>
            </Label>
            <Input
              id="referenceNumber"
              placeholder={t("stockAdjustment.sourceReferencePlaceholder")}
              value={form.referenceNumber}
              onChange={(e) => setForm({ ...form, referenceNumber: e.target.value })}
              className="dark:bg-slate-800 dark:text-white dark:border-slate-600"
              required
              maxLength={100}
            />
          </div>

          {/* Notes */}
          <div className="space-y-2">
            <Label htmlFor="notes" className="dark:text-slate-200">
              {t("stockAdjustment.notes", "Notes")}
            </Label>
            <Input
              id="notes"
              placeholder={t("stockAdjustment.enterNotes", "Additional notes...")}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="dark:bg-slate-800 dark:text-white dark:border-slate-600"
            />
          </div>

          <DialogFooter className="pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={adjustmentMutation.isPending}
              className="dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {t("common.cancel", "Cancel")}
            </Button>
            <Button
              type="submit"
              disabled={adjustmentMutation.isPending || !form.product || !form.quantity}
              className={form.type === "in" ? "bg-green-600 hover:bg-green-700" : "bg-red-600 hover:bg-red-700"}
            >
              {adjustmentMutation.isPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  {t("common.processing", "Processing...")}
                </>
              ) : (
                <>
                  {form.type === "in" ? (
                    <TrendingUp className="mr-2 h-4 w-4" />
                  ) : (
                    <TrendingDown className="mr-2 h-4 w-4" />
                  )}
                  {form.type === "in"
                    ? t("stockAdjustment.addStock", "Add Stock")
                    : t("stockAdjustment.removeStock", "Remove Stock")}
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
