import { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  Box,
  Paper,
  Typography,
  TextField,
  Button,
  TablePagination,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Chip,
  IconButton,
  CircularProgress,
  InputAdornment,
} from '@mui/material';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/app/components/ui/dialog';
import {
  Search as SearchIcon,
  ShieldAlert as QuarantineIcon,
  ShieldCheck as UnquarantineIcon,
  RefreshCw as RefreshIcon,
  Boxes,
} from 'lucide-react';
import { EmptyState } from '@/app/components/EmptyState';
import { useCurrency } from '@/contexts/CurrencyContext';
import { useAuth } from '@/contexts/AuthContext';
import { stockBatchApi, StockBatch, warehousesApi, productsApi, tillApi } from '@/lib/api';
import { Layout } from '../layout/Layout';
import { toast } from 'sonner';

interface Product {
  _id: string;
  name: string;
  sku: string;
  customFields?: { pharmacy?: Record<string, unknown> };
}

interface Warehouse {
  _id: string;
  name: string;
  code: string;
}

export default function BatchesPage() {
  const [searchParams] = useSearchParams();
  const { t } = useTranslation();
  const { baseCurrency, formatCurrency } = useCurrency();
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const [batches, setBatches] = useState<StockBatch[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState<string | null>(null);
  const isDark = () => document.documentElement.classList.contains('dark');
  const [dark, setDark] = useState(isDark());

  // Pagination
  const [page, setPage] = useState(0);
  const [limit, setLimit] = useState(10);
  const [total, setTotal] = useState(0);
  const [riskBatches, setRiskBatches] = useState<StockBatch[]>([]);
  const [riskLoading, setRiskLoading] = useState(false);
  const [pharmacyMode, setPharmacyMode] = useState(false);
  const [recallDraft, setRecallDraft] = useState<{ batch: StockBatch; status: 'active' | 'recalled' } | null>(null);
  const [recallReason, setRecallReason] = useState('');
  const [priceCeilingDraft, setPriceCeilingDraft] = useState<{ batch: StockBatch; value: string } | null>(null);
  const [traceBatch, setTraceBatch] = useState<StockBatch | null>(null);
  const [traceData, setTraceData] = useState<Awaited<ReturnType<typeof stockBatchApi.getGenealogy>>['data'] | null>(null);
  const [traceLoading, setTraceLoading] = useState(false);
  const [traceError, setTraceError] = useState('');
  const [tracePage, setTracePage] = useState(1);
  const tracePagination = traceData?.genealogy.soldToCustomersPagination;

  // Filters
  const initialSearch = searchParams.get('search') || '';
  const [search, setSearch] = useState(initialSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(initialSearch);
  const filterOptionsLoadedRef = useRef(false);
  const [productFilter, setProductFilter] = useState(() => searchParams.get('product') || '');
  const [warehouseFilter, setWarehouseFilter] = useState(() => searchParams.get('warehouse') || '');
  const [quarantinedFilter, setQuarantinedFilter] = useState<'' | 'true' | 'false'>('');
  const [expiryFilter, setExpiryFilter] = useState('');

  useEffect(() => {
    const observer = new MutationObserver(() => setDark(isDark()));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let active = true;
    void tillApi.listRegisters()
      .then((response) => {
        if (!active) return;
        setPharmacyMode((response.data || []).some((register) =>
          String(register.systemTillType || 'retail').toLowerCase() === 'pharmacy'));
      })
      .catch(() => {
        if (active) setPharmacyMode(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search), 400);
    return () => window.clearTimeout(timer);
  }, [search]);

  const loadFilterOptions = async () => {
    try {
      const [productsResponse, warehousesResponse] = await Promise.all([
        productsApi.getAll({ limit: 200, forPicker: '1' }),
        warehousesApi.getAll({ limit: 200 }),
      ]);

      if (productsResponse.success && productsResponse.data) {
        setProducts(Array.isArray(productsResponse.data) ? productsResponse.data as Product[] : []);
      }
      if (warehousesResponse.success && (warehousesResponse as any).data) {
        const warehousesData = Array.isArray((warehousesResponse as any).data)
          ? (warehousesResponse as any).data
          : [];
        setWarehouses(warehousesData);
      }
    } catch (err) {
      console.error('Failed to load batch filter options:', err);
    }
  };

  useEffect(() => {
    if (loading || filterOptionsLoadedRef.current) return;
    filterOptionsLoadedRef.current = true;
    window.setTimeout(loadFilterOptions, 0);
  }, [loading]);

  // Load batches
  const fetchBatches = async () => {
    setLoading(true);
    try {
      const params: any = {
        page: page + 1,
        limit,
      };

      if (pharmacyMode) params.expiryPriority = true;
      if (debouncedSearch) params.search = debouncedSearch;
      if (productFilter) params.product = productFilter;
      if (warehouseFilter) params.warehouse = warehouseFilter;
      if (quarantinedFilter !== '') params.isQuarantined = quarantinedFilter === 'true';

      const response = await stockBatchApi.getAll(params);

      if (response.success && response.data) {
        let filteredBatches = response.data;

        // Client-side filtering for expiry_before (backend doesn't support this filter)
        if (expiryFilter) {
          const expiryDate = new Date(expiryFilter);
          filteredBatches = filteredBatches.filter((b) => {
            if (!b.expiryDate) return false;
            return new Date(b.expiryDate) <= expiryDate;
          });
        }

        setBatches(filteredBatches);
        setTotal(response.pagination?.total || filteredBatches.length);
      }
    } catch (err) {
      console.error('Failed to load batches:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchRiskBatches = async () => {
    setRiskLoading(true);
    try {
      const response = await stockBatchApi.getExpiring({ days: 30 });
      if (response.success && response.data) setRiskBatches(response.data);
    } catch (err) {
      console.error('Failed to load expiry risk batches:', err);
    } finally {
      setRiskLoading(false);
    }
  };

  useEffect(() => {
    fetchBatches();
  }, [page, limit, debouncedSearch, productFilter, warehouseFilter, quarantinedFilter, expiryFilter, pharmacyMode]);

  useEffect(() => {
    void fetchRiskBatches();
    const timer = window.setInterval(() => void fetchRiskBatches(), 5 * 60 * 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Handle page change
  const handleChangePage = (_: unknown, newPage: number) => {
    setPage(newPage);
  };

  // Handle rows per page change
  const handleChangeRowsPerPage = (event: React.ChangeEvent<HTMLInputElement>) => {
    setLimit(parseInt(event.target.value, 10));
    setPage(0);
  };

  const handleRecall = async () => {
    if (!recallDraft) return;
    const reason = recallReason.trim();
    if (reason.length < 3) {
      toast.error(t('common.batches.reasonRequired'));
      return;
    }
    const { batch, status } = recallDraft;
    const batchId = batch._id;
    setUpdating(batchId);
    try {
      const response = await stockBatchApi.setRecall(batchId, status, reason);
      if (response.success) {
        toast.success(status === 'recalled'
          ? t('common.batches.recalledAndQuarantined')
          : t('common.batches.recallCleared'));
        setRecallDraft(null);
        setRecallReason('');
        void fetchBatches();
        void fetchRiskBatches();
      }
    } catch (error) {
      console.error('Failed to update batch recall:', error);
      toast.error(error instanceof Error ? error.message : t('common.batches.recallUpdateFailed'));
    } finally {
      setUpdating(null);
    }
  };

  const openRecallDialog = (batchId: string) => {
    const batch = batches.find((candidate) => candidate._id === batchId)
      || riskBatches.find((candidate) => candidate._id === batchId);
    if (!batch) return;
    setRecallDraft({
      batch,
      status: batch.recallStatus === 'recalled' ? 'active' : 'recalled',
    });
    setRecallReason('');
  };

  const loadRecallTracePage = async (batch: StockBatch, page: number) => {
    setTraceLoading(true);
    setTraceError('');
    try {
      const response = await stockBatchApi.getGenealogy(batch._id, { page, limit: 100 });
      if (!response.success) throw new Error(t('common.batches.traceLoadFailed'));
      setTraceData(response.data);
      setTracePage(response.data.genealogy.soldToCustomersPagination?.page || page);
    } catch (error) {
      setTraceError(error instanceof Error ? error.message : t('common.batches.traceLoadFailed'));
    } finally {
      setTraceLoading(false);
    }
  };

  const openRecallTrace = (batch: StockBatch) => {
    setTraceBatch(batch);
    setTraceData(null);
    setTracePage(1);
    void loadRecallTracePage(batch, 1);
  };

  // Toggle quarantine
  const handleToggleQuarantine = async (batchId: string) => {
    setUpdating(batchId);
    try {
      const batch = batches.find((candidate) => candidate._id === batchId)
        || riskBatches.find((candidate) => candidate._id === batchId);
      if (!batch) return;
      const nextState = !batch.isQuarantined;
      const response = await stockBatchApi.toggleQuarantine(batchId, nextState);
      if (response.success) {
        setBatches((prev) =>
          prev.map((b) =>
            b._id === batchId ? { ...b, isQuarantined: response.data.isQuarantined } : b
          )
        );
        setRiskBatches((prev) => prev.map((b) => b._id === batchId ? { ...b, isQuarantined: response.data.isQuarantined } : b));
        toast.success(response.data.isQuarantined
          ? t('common.batches.quarantineSuccess')
          : t('common.batches.unquarantineSuccess'));
        void fetchBatches();
        void fetchRiskBatches();
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['products'] }),
          queryClient.invalidateQueries({ queryKey: ['stock'] }),
          queryClient.invalidateQueries({ queryKey: ['stock-levels'] }),
          queryClient.invalidateQueries({ queryKey: ['pos', 'products'] }),
        ]);
        const changedAt = String(Date.now());
        localStorage.setItem('kubika:inventory-quarantine-updated', changedAt);
        window.dispatchEvent(new CustomEvent('kubika:inventory-quarantine-updated', { detail: { changedAt } }));
      }
    } catch (err) {
      console.error('Failed to toggle quarantine:', err);
      toast.error(t('common.batches.quarantineFailed'));
    } finally {
      setUpdating(null);
    }
  };

  const handleSavePharmacyPriceCeiling = async () => {
    if (!priceCeilingDraft) return;
    const value = priceCeilingDraft.value.trim() ? Number(priceCeilingDraft.value) : null;
    if (value != null && (!Number.isFinite(value) || value <= 0 || value > 1_000_000_000)) {
      toast.error(t('common.batches.ceilingPositiveRequired'));
      return;
    }
    setUpdating(priceCeilingDraft.batch._id);
    try {
      const response = await stockBatchApi.update(priceCeilingDraft.batch._id, { pharmacyPriceCeiling: value });
      if (!response.success) throw new Error(t('common.batches.ceilingSaveFailed'));
      setBatches((current) => current.map((batch) => batch._id === response.data._id
        ? { ...batch, pharmacyPriceCeiling: response.data.pharmacyPriceCeiling } : batch));
      setRiskBatches((current) => current.map((batch) => batch._id === response.data._id
        ? { ...batch, pharmacyPriceCeiling: response.data.pharmacyPriceCeiling } : batch));
      setPriceCeilingDraft(null);
      toast.success(t('common.batches.ceilingSaved'));
      await queryClient.invalidateQueries({ queryKey: ['pos', 'products'] });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t('common.batches.ceilingSaveFailed'));
    } finally {
      setUpdating(null);
    }
  };

  // Format date
  const formatDate = (dateVal?: string | Date | null) => {
    if (!dateVal) return '-';
    try {
      const date = dateVal instanceof Date ? dateVal : new Date(dateVal);
      if (isNaN(date.getTime())) return '-';
      return date.toLocaleDateString();
    } catch {
      return '-';
    }
  };

// Check if batch is expired
  const isExpired = (expiryDate?: string | Date | null) => {
    if (!expiryDate) return false;
    try {
      const date = expiryDate instanceof Date ? expiryDate : new Date(expiryDate);
      return date < new Date();
    } catch {
      return false;
    }
  };

  // Check if batch is nearing expiry (within 30 days)
  const isNearingExpiry = (expiryDate?: string | Date | null) => {
    if (!expiryDate) return false;
    
    try {
      const date = expiryDate instanceof Date ? expiryDate : new Date(expiryDate);
      const thirtyDaysFromNow = new Date();
      thirtyDaysFromNow.setDate(thirtyDaysFromNow.getDate() + 30);
      
      return date <= thirtyDaysFromNow && date > new Date();
    } catch {
      return false;
    }
  };

  const toNum = (value?: string | number | null) => {
    if (value == null) return 0;
    const parsed = typeof value === 'number' ? value : parseFloat(value);
    return Number.isFinite(parsed) ? parsed : 0;
  };

  const totalQty = batches.reduce((sum, batch) => sum + toNum(batch.qtyOnHand), 0);
  const totalValue = batches.reduce((sum, batch) => sum + (toNum(batch.qtyOnHand) * toNum(batch.unitCost)), 0);
  const quarantinedCount = batches.filter((batch) => batch.isQuarantined).length;
  const expiryRiskCount = batches.filter((batch) => isExpired(batch.expiryDate) || isNearingExpiry(batch.expiryDate)).length;
  const hasExpiredRisk = riskBatches.some((batch) => isExpired(batch.expiryDate));
  return (
    <Layout>
      <div className="min-h-screen w-full min-w-0 max-w-full overflow-x-hidden bg-slate-50 dark:bg-slate-900">
        <Box sx={{ p: { xs: 2, sm: 3 }, width: '100%', maxWidth: '100%', minWidth: 0, boxSizing: 'border-box' }} className="dark:text-white">
          <div className="mb-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <Typography variant="h5" component="h1" sx={{ color: dark ? '#f8fafc' : '#0f172a', fontWeight: 850 }}>
                  {pharmacyMode ? t('common.batches.medicineBatches') : t('common.batches.title', 'Batches')}
                </Typography>
                <Typography variant="body2" sx={{ color: dark ? '#94a3b8' : '#64748b' }}>
                  {pharmacyMode
                    ? t('common.batches.medicineSubtitle')
                    : t('common.batches.subtitle')}
                </Typography>
              </div>
              <Button
                variant="outlined"
                startIcon={<RefreshIcon size={18} />}
                onClick={() => { void fetchBatches(); void fetchRiskBatches(); }}
                sx={{ borderColor: dark ? '#475569' : '#cbd5e1', color: dark ? '#e2e8f0' : '#334155' }}
              >
                {t('common.refresh', 'Refresh')}
              </Button>
            </div>
          </div>

          <Paper sx={{
            p: { xs: 2, sm: 2.5 },
            mb: 2.5,
            border: `1px solid ${dark ? (hasExpiredRisk ? '#7f1d1d' : '#78350f') : (hasExpiredRisk ? '#fca5a5' : '#fcd34d')}`,
            backgroundColor: dark ? (hasExpiredRisk ? '#1f1215' : '#1c1917') : (hasExpiredRisk ? '#fff1f2' : '#fffbeb'),
            boxShadow: 'none',
          }}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <Typography variant="h6" sx={{ color: dark ? (hasExpiredRisk ? '#fecaca' : '#fde68a') : (hasExpiredRisk ? '#991b1b' : '#92400e'), fontWeight: 700 }}>{t('common.batches.expiryRiskTitle')}</Typography>
                <Typography variant="body2" sx={{ color: dark ? '#e2e8f0' : '#57534e' }}>{t('common.batches.expiryRiskDescription')}</Typography>
              </div>
              <Chip label={riskLoading ? t('common.batches.updating') : t('common.batches.batchCount', { count: riskBatches.length })} color={riskBatches.length ? 'warning' : 'default'} size="small" />
            </div>
            {riskBatches.length === 0 ? (
              <Typography variant="body2" sx={{ color: dark ? '#94a3b8' : '#64748b' }}>{riskLoading ? t('common.batches.checkingExpiry') : t('common.batches.noExpiryRisk')}</Typography>
            ) : (
              <div className="grid min-w-0 gap-2 lg:grid-cols-2 xl:grid-cols-3">
                {riskBatches.slice(0, 12).map((batch) => {
                  const expired = isExpired(batch.expiryDate);
                  const productName = typeof batch.product === 'object' ? batch.product.name : batch.batchNo;
                  const warehouseName = typeof batch.warehouse === 'object' ? batch.warehouse.name : t('common.batches.warehouse');
                  return <div key={batch._id} className={`flex min-w-0 flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between ${expired ? 'border-red-300 bg-red-50 dark:border-red-800 dark:bg-red-950/40' : 'border-amber-200 bg-white/70 dark:border-amber-800 dark:bg-amber-950/20'}`}>
                    <div className="min-w-0 flex-1">
                      <Typography variant="body2" fontWeight={700} noWrap sx={{ color: dark ? '#f8fafc' : '#0f172a' }}>{productName}</Typography>
                      <Typography variant="caption" display="block" sx={{ color: dark ? '#cbd5e1' : '#475569', overflowWrap: 'anywhere' }}>{t('common.batches.batchLabel')} {batch.batchNo} · {warehouseName} · {t('common.batches.expires')} {formatDate(batch.expiryDate)}</Typography>
                      <Chip size="small" color={batch.isQuarantined ? 'default' : expired ? 'error' : 'warning'} label={batch.isQuarantined ? t('common.batches.quarantinedUnavailable') : expired ? t('common.batches.expiredReviewNow') : t('common.batches.expiringSoon')} sx={{ mt: 0.75, height: 22 }} />
                    </div>
                    <Button size="small" variant={batch.isQuarantined ? 'outlined' : 'contained'} disabled={!hasPermission('stock:update') || updating === batch._id || (batch.quarantineReason === 'temperature_excursion' && batch.isQuarantined)} title={batch.quarantineReason === 'temperature_excursion' ? t('common.batches.reviewTemperatureExcursion') : undefined} onClick={() => void handleToggleQuarantine(batch._id)} sx={{ flexShrink: 0, width: { xs: '100%', sm: 'auto' }, whiteSpace: 'nowrap' }}>
                      {batch.isQuarantined ? t('common.batches.unquarantine') : t('common.batches.quarantine')}
                    </Button>
                  </div>;
                })}
              </div>
            )}
            {riskBatches.length > 12 && <Typography variant="caption" display="block" sx={{ mt: 1.5, color: dark ? '#94a3b8' : '#64748b' }}>{t('common.batches.showingRiskCount', { shown: 12, count: riskBatches.length })}</Typography>}
          </Paper>

          <div className="mb-5 grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-4">
            {[
              [t('common.batches.batchesInView'), total.toLocaleString(), t('common.batches.loadedCount', { count: batches.length })],
              [t('common.batches.quantityOnHand'), totalQty.toLocaleString(undefined, { maximumFractionDigits: 2 }), t('common.batches.acrossFilters')],
              [t('common.batches.batchValue'), formatCurrency(totalValue, baseCurrency), t('common.batches.qtyTimesCost')],
              [t('common.batches.expiryQuarantineRisk'), `${expiryRiskCount + quarantinedCount}`, t('common.batches.expiryQuarantineDetail', { expiry: expiryRiskCount, quarantine: quarantinedCount })],
            ].map(([label, value, sub]) => (
              <Paper key={label} sx={{ p: 2.75, backgroundColor: dark ? '#111827' : 'white', border: `1px solid ${dark ? '#334155' : '#e2e8f0'}`, boxShadow: 'none', borderRadius: 2 }}>
                <Typography variant="caption" sx={{ color: dark ? '#94a3b8' : '#64748b', textTransform: 'uppercase', letterSpacing: 0.8, fontWeight: 800 }}>
                  {label}
                </Typography>
                <Typography variant="h5" sx={{ color: dark ? '#f8fafc' : '#0f172a', fontWeight: 850, mt: 1 }}>
                  {value}
                </Typography>
                <Typography variant="caption" sx={{ color: dark ? '#94a3b8' : '#64748b' }}>{sub}</Typography>
              </Paper>
            ))}
          </div>

          {/* Filters */}
          <Paper sx={{ p: 2.5, mb: 3, backgroundColor: dark ? '#1e293b' : 'white', border: `1px solid ${dark ? '#334155' : '#e2e8f0'}`, boxShadow: 'none', borderRadius: 2 }}>
            <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', alignItems: 'center', width: '100%', minWidth: 0, '& > *': { maxWidth: '100%' } }}>
              {/* Search */}
              <TextField
                placeholder={t('common.batches.searchBatch', 'Search medicine, SKU, batch, or lot')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                size="small"
                sx={{
                  minWidth: 220,
                  '& .MuiInputBase-root': { backgroundColor: dark ? '#0f172a' : 'white', color: dark ? '#e2e8f0' : '#0f172a' },
                  '& .MuiOutlinedInput-notchedOutline': { borderColor: dark ? '#334155' : '#cbd5e1' },
                }}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon size={18} className="dark:text-slate-400" />
                    </InputAdornment>
                  ),
                }}
              />

              {/* Product Filter */}
              <FormControl size="small" sx={{ minWidth: 200 }}>
                <InputLabel sx={{ color: dark ? '#94a3b8' : '#64748b' }}>{t('common.batches.product', 'Product')}</InputLabel>
                <Select
                  value={productFilter}
                  label={t('common.batches.product', 'Product')}
                  onChange={(e) => setProductFilter(e.target.value)}
                  sx={{ backgroundColor: dark ? '#0f172a' : 'white', color: dark ? '#e2e8f0' : '#0f172a', '& .MuiOutlinedInput-notchedOutline': { borderColor: dark ? '#334155' : '#cbd5e1' } }}
                >
                  <MenuItem value="" className="dark:text-white">{t('common.all', 'All')}</MenuItem>
                  {productFilter && !products.some((product) => product._id === productFilter) && (
                    <MenuItem value={productFilter} disabled className="dark:text-white">{t('common.batches.selectedMedicineCheckout')}</MenuItem>
                  )}
                  {products.map((p) => (
                    <MenuItem key={p._id} value={p._id} className="dark:text-white">
                      {p.name} ({p.sku})
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>

              {/* Warehouse Filter */}
              <FormControl size="small" sx={{ minWidth: 180 }}>
                <InputLabel sx={{ color: dark ? '#94a3b8' : '#64748b' }}>{t('common.batches.warehouse', 'Warehouse')}</InputLabel>
                <Select
                  value={warehouseFilter}
                  label={t('common.batches.warehouse', 'Warehouse')}
                  onChange={(e) => setWarehouseFilter(e.target.value)}
                  sx={{ backgroundColor: dark ? '#0f172a' : 'white', color: dark ? '#e2e8f0' : '#0f172a', '& .MuiOutlinedInput-notchedOutline': { borderColor: dark ? '#334155' : '#cbd5e1' } }}
                >
                  <MenuItem value="" className="dark:text-white">{t('common.all', 'All')}</MenuItem>
                  {warehouseFilter && !warehouses.some((warehouse) => warehouse._id === warehouseFilter) && (
                    <MenuItem value={warehouseFilter} disabled className="dark:text-white">{t('common.batches.selectedWarehouseCheckout')}</MenuItem>
                  )}
                  {warehouses.map((w) => (
                    <MenuItem key={w._id} value={w._id} className="dark:text-white">
                      {w.name} ({w.code})
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>

              {/* Quarantined Filter */}
              <FormControl size="small" sx={{ minWidth: 150 }}>
                <InputLabel sx={{ color: dark ? '#94a3b8' : '#64748b' }}>{t('common.batches.quarantined', 'Quarantined')}</InputLabel>
                <Select
                  value={quarantinedFilter}
                  label={t('common.batches.quarantined', 'Quarantined')}
                  onChange={(e) => setQuarantinedFilter(e.target.value as '' | 'true' | 'false')}
                  sx={{ backgroundColor: dark ? '#0f172a' : 'white', color: dark ? '#e2e8f0' : '#0f172a', '& .MuiOutlinedInput-notchedOutline': { borderColor: dark ? '#334155' : '#cbd5e1' } }}
                >
                  <MenuItem value="" className="dark:text-white">{t('common.all', 'All')}</MenuItem>
                  <MenuItem value="true" className="dark:text-white">{t('common.yes', 'Yes')}</MenuItem>
                  <MenuItem value="false" className="dark:text-white">{t('common.no', 'No')}</MenuItem>
                </Select>
              </FormControl>

              {/* Expiry Before Filter */}
              <TextField
                type="date"
                label={t('common.batches.expiryBefore', 'Expiry Before')}
                value={expiryFilter}
                onChange={(e) => setExpiryFilter(e.target.value)}
                size="small"
                sx={{
                  minWidth: 180,
                  '& .MuiInputBase-root': { backgroundColor: dark ? '#0f172a' : 'white', color: dark ? '#e2e8f0' : '#0f172a' },
                  '& .MuiInputLabel-root': { color: dark ? '#94a3b8' : '#64748b' },
                  '& .MuiOutlinedInput-notchedOutline': { borderColor: dark ? '#334155' : '#cbd5e1' },
                }}
                InputLabelProps={{ shrink: true }}
              />
            </Box>
          </Paper>

          <Paper sx={{ backgroundColor: dark ? '#111827' : 'white', border: `1px solid ${dark ? '#334155' : '#e2e8f0'}`, boxShadow: 'none', borderRadius: 2, overflow: 'hidden' }}>
            <Box sx={{ px: 3, py: 2.25, borderBottom: `1px solid ${dark ? '#334155' : '#e2e8f0'}` }}>
              <Typography variant="subtitle1" sx={{ color: dark ? '#f8fafc' : '#0f172a', fontWeight: 850 }}>{t('common.batches.registerTitle')}</Typography>
              <Typography variant="caption" sx={{ color: dark ? '#94a3b8' : '#64748b' }}>{t('common.batches.registerDescription')}</Typography>
            </Box>
            <Box sx={{ p: 2.5 }}>
              {loading ? (
                <Box sx={{ display: 'flex', justifyContent: 'center', py: 7 }}>
                  <CircularProgress />
                </Box>
              ) : batches.length === 0 ? (
                <EmptyState
                  compact
                  icon={Boxes}
                  title={t('common.batches.noBatches', 'No batches yet')}
                  description={t('common.batches.noBatchesHint', 'Received batch lots will appear here with expiry tracking and quarantine controls.')}
                />
              ) : (
                <div className="grid gap-3">
                  {batches.map((batch) => {
                    const expired = isExpired(batch.expiryDate);
                    const expiringSoon = isNearingExpiry(batch.expiryDate);
                    const qtyOnHand = toNum(batch.qtyOnHand);
                    const reservedQuantity = toNum(batch.reservedQuantity);
                    const availableQuantity = Math.max(0, qtyOnHand - reservedQuantity);
                    const batchValue = qtyOnHand * toNum(batch.unitCost);
                    return (
                      <div
                        key={batch._id}
                        className={`grid gap-4 rounded-lg border p-4 shadow-sm transition lg:grid-cols-[1.1fr_1fr_0.9fr_0.9fr_auto] ${batch.isQuarantined ? 'border-red-300 bg-red-50/70 dark:border-red-900 dark:bg-red-950/25' : 'border-slate-200 bg-white hover:border-blue-300 dark:border-slate-700 dark:bg-slate-950/60 dark:hover:border-blue-800'}`}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-md bg-slate-100 px-2 py-1 font-mono text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{batch.batchNo}</span>
                            {batch.isQuarantined && <Chip icon={<QuarantineIcon size={14} />} label={t('common.batches.quarantinedUnavailable')} color="error" size="small" />}
                            {pharmacyMode && batch.quarantineReason === 'temperature_excursion' && <Chip label={t('common.batches.coldChainReview')} color="warning" size="small" />}
                            {pharmacyMode && batch.recallStatus === 'recalled' && <Chip label={t('common.batches.recalledNotForSale')} color="error" size="small" />}
                            {pharmacyMode && batch.lotNumber && <Chip label={`${t('common.batches.lotLabel')} ${batch.lotNumber}`} variant="outlined" size="small" />}
                          </div>
                          <p className="mt-2 truncate text-sm font-bold text-slate-950 dark:text-white">{batch.product?.name || '-'}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">{batch.product?.sku || '-'}</p>
                        </div>
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{t('common.batches.warehouse')}</p>
                          <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">{batch.warehouse?.name || '-'}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">{batch.warehouse?.code || '-'}</p>
                        </div>
                        <div className="rounded-md bg-slate-50 p-3 dark:bg-slate-900">
                          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{t('common.batches.qtyOnHand')}</p>
                          <p className={`mt-1 text-xl font-black ${batch.isQuarantined ? 'text-red-700 dark:text-red-300' : 'text-slate-950 dark:text-white'}`}>{qtyOnHand.toLocaleString(undefined, { maximumFractionDigits: 2 })}</p>
                          {batch.isQuarantined && <p className="mt-1 text-xs font-semibold text-red-700 dark:text-red-300">{t('common.batches.excludedFromAvailable')}</p>}
                          {!batch.isQuarantined && <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{availableQuantity.toLocaleString(undefined, { maximumFractionDigits: 2 })} {t('common.batches.unreserved')}{reservedQuantity > 0 ? ` · ${reservedQuantity.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${t('common.batches.reserved')}` : ''}</p>}
                          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{formatCurrency(toNum(batch.unitCost), baseCurrency)} {t('common.batches.unitCost')}</p>
                        </div>
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{t('common.batches.expiryDate')}</p>
                          <p className={`mt-1 text-sm font-bold ${expired ? 'text-red-500' : expiringSoon ? 'text-amber-500' : 'text-slate-900 dark:text-white'}`}>
                            {formatDate(batch.expiryDate)}
                          </p>
                          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{t('common.batches.manufactureShort')} {formatDate(batch.manufactureDate)}</p>
                          {(expired || expiringSoon) && (
                            <Chip label={expired ? t('common.batches.expired', 'Expired') : t('common.batches.expiringSoon', 'Expiring Soon')} color={expired ? 'error' : 'warning'} size="small" sx={{ mt: 1 }} />
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-4 lg:flex-col lg:items-end">
                          <div className="text-left lg:text-right">
                            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{t('common.batches.value')}</p>
                            <p className="mt-1 font-mono text-sm font-bold text-slate-950 dark:text-white">{formatCurrency(batchValue, baseCurrency)}</p>
                          </div>
                          <IconButton
                            size="small"
                            onClick={() => handleToggleQuarantine(batch._id)}
                            disabled={!hasPermission('stock:update') || updating === batch._id || (batch.quarantineReason === 'temperature_excursion' && batch.isQuarantined)}
                            aria-label={batch.isQuarantined ? t('common.batches.removeQuarantineAria') : t('common.batches.quarantineAria')}
                            title={batch.quarantineReason === 'temperature_excursion' ? t('common.batches.reviewTemperatureExcursion') : batch.isQuarantined ? t('common.batches.unquarantine', 'Remove Quarantine') : t('common.batches.quarantine', 'Quarantine')}
                            sx={{ border: `1px solid ${dark ? '#334155' : '#cbd5e1'}`, color: dark ? '#e2e8f0' : '#334155' }}
                          >
                            {updating === batch._id ? <CircularProgress size={18} /> : batch.isQuarantined ? <UnquarantineIcon size={18} /> : <QuarantineIcon size={18} />}
                          </IconButton>
                          {pharmacyMode && (
                            <div className="flex flex-wrap justify-end gap-2">
                              {batch.product?.customFields?.pharmacy && (
                                <Button size="small" variant="outlined" disabled={!hasPermission('stock:update')} onClick={() => setPriceCeilingDraft({
                                  batch,
                                  value: batch.pharmacyPriceCeiling == null ? '' : String(batch.pharmacyPriceCeiling),
                                })}>
                                  {batch.pharmacyPriceCeiling == null ? t('common.batches.setPriceCeiling') : t('common.batches.editPriceCeiling')}
                                </Button>
                              )}
                              <Button size="small" variant="outlined" disabled={!hasPermission('stock:read') || traceLoading} onClick={() => void openRecallTrace(batch)}>
                                {t('common.batches.recallTrace')}
                              </Button>
                              <Button
                                size="small"
                                color={batch.recallStatus === 'recalled' ? 'success' : 'error'}
                                variant="outlined"
                                disabled={!hasPermission('stock:update') || updating === batch._id}
                                onClick={() => openRecallDialog(batch._id)}
                              >
                                {batch.recallStatus === 'recalled' ? t('common.batches.clearRecall') : t('common.batches.markRecalled')}
                              </Button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Box>
            <TablePagination
              rowsPerPageOptions={[5, 10, 25, 50]}
              component="div"
              count={total}
              rowsPerPage={limit}
              page={page}
              onPageChange={handleChangePage}
              onRowsPerPageChange={handleChangeRowsPerPage}
              labelRowsPerPage={t('common.batches.rowsPerPage')}
              labelDisplayedRows={({ from, to, count }) => t('common.batches.displayedRows', { from, to, count: typeof count === 'number' ? count : Number(count) })}
              getItemAriaLabel={(type) => t(`common.batches.pagination.${type}`)}
              sx={{
                backgroundColor: dark ? '#0f172a' : '#f8fafc',
                color: dark ? '#e2e8f0' : '#334155',
                borderTop: `1px solid ${dark ? '#334155' : '#e2e8f0'}`,
                '& .MuiTablePagination-toolbar': { flexWrap: { xs: 'wrap', sm: 'nowrap' }, justifyContent: { xs: 'center', sm: 'flex-end' }, px: { xs: 1, sm: 2 }, rowGap: 0.5 },
                '& .MuiTablePagination-spacer': { display: { xs: 'none', sm: 'block' } },
              }}
            />
          </Paper>
          <Dialog open={priceCeilingDraft !== null} onOpenChange={(open) => { if (!open && !updating) setPriceCeilingDraft(null); }}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{t('common.batches.ceilingDialogTitle')}</DialogTitle>
                <DialogDescription>
                  {t('common.batches.ceilingDialogDescription', { product: priceCeilingDraft?.batch.product.name || '', batch: priceCeilingDraft?.batch.batchNo || '' })}
                </DialogDescription>
              </DialogHeader>
              <label className="space-y-2 text-sm font-medium">
                {t('common.batches.maxPrice')}
                <TextField
                  fullWidth
                  size="small"
                  type="number"
                  inputProps={{ min: 0.01, step: 0.01 }}
                  value={priceCeilingDraft?.value || ''}
                  onChange={(event) => setPriceCeilingDraft((current) => current ? { ...current, value: event.target.value } : current)}
                  placeholder={t('common.batches.ceilingPlaceholder')}
                />
              </label>
              <DialogFooter>
                <Button variant="outlined" onClick={() => setPriceCeilingDraft(null)} disabled={updating !== null}>{t('common.batches.cancel')}</Button>
                <Button variant="contained" onClick={() => void handleSavePharmacyPriceCeiling()} disabled={!hasPermission('stock:update') || !priceCeilingDraft || updating === priceCeilingDraft.batch._id}>
                  {updating ? t('common.batches.saving') : t('common.batches.saveCeiling')}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <Dialog open={recallDraft !== null} onOpenChange={(open) => {
            if (!open && !updating) {
              setRecallDraft(null);
              setRecallReason('');
            }
          }}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{recallDraft?.status === 'recalled' ? t('common.batches.recallDialogTitle') : t('common.batches.clearRecallDialogTitle')}</DialogTitle>
                <DialogDescription>
                  {t('common.batches.recallDialogDescription', { product: recallDraft?.batch.product.name || '', batch: recallDraft?.batch.batchNo || '' })}
                </DialogDescription>
              </DialogHeader>
              <label className="space-y-2 text-sm font-medium">
                {t('common.batches.reason')}
                <textarea
                  autoFocus
                  maxLength={500}
                  value={recallReason}
                  onChange={(event) => setRecallReason(event.target.value)}
                  className="min-h-24 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
                  placeholder={t('common.batches.recallReasonPlaceholder')}
                />
              </label>
              <DialogFooter>
                <Button variant="outlined" onClick={() => setRecallDraft(null)} disabled={updating !== null}>{t('common.batches.cancel')}</Button>
                <Button
                  variant="contained"
                  color={recallDraft?.status === 'recalled' ? 'error' : 'success'}
                  onClick={() => void handleRecall()}
                  disabled={!hasPermission('stock:update') || !recallDraft || updating === recallDraft.batch._id || recallReason.trim().length < 3}
                >
                  {updating ? t('common.batches.saving') : recallDraft?.status === 'recalled' ? t('common.batches.recallAndQuarantine') : t('common.batches.clearRecall')}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          <Dialog open={traceBatch !== null} onOpenChange={(open) => { if (!open) { setTraceBatch(null); setTraceData(null); setTraceError(''); setTracePage(1); } }}>
            <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-4xl">
              <DialogHeader>
                <DialogTitle>{t('common.batches.recallTraceTitle')}</DialogTitle>
                <DialogDescription>
                  {t('common.batches.recallTraceDescription', { product: traceBatch?.product?.name || '', batch: traceBatch?.batchNo || '' })}
                </DialogDescription>
              </DialogHeader>
              {traceLoading ? <div className="py-8 text-center text-sm text-muted-foreground">{t('common.batches.loadingInvoiceTrace')}</div>
                : traceError ? <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{traceError}</p>
                  : <>
                    {Boolean(traceData?.genealogy.unlinkedInvoiceSales?.length) && <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100"><p className="font-bold">{t('common.batches.reconcileOlder')}</p><p>{t('common.batches.reconcileOlderDescription')}</p><ul className="list-disc pl-5">{traceData?.genealogy.unlinkedInvoiceSales?.map((sale, index) => <li key={`${sale.invoiceId}-${index}`}>{sale.invoiceNumber || sale.invoiceId} · {formatDate(sale.movementDate)} · {sale.batchNumberText}</li>)}</ul></div>}
                    {traceData?.genealogy.soldToCustomers?.length ? <div className="overflow-x-auto rounded-lg border border-border"><table className="w-full min-w-[720px] text-left text-sm"><thead className="bg-muted text-xs uppercase"><tr><th className="p-3">{t('common.batches.invoiceDate')}</th><th className="p-3">{t('common.batches.customer')}</th><th className="p-3">{t('pages.priceLists.product')}</th><th className="p-3">{t('common.batches.batchQuantitySold')}</th><th className="p-3">{t('common.batches.invoiceLineQuantity')}</th><th className="p-3">{t('common.status')}</th></tr></thead><tbody>{traceData.genealogy.soldToCustomers.map((sale, index) => <tr key={`${sale.invoiceId}-${index}`} className="border-t border-border"><td className="p-3 font-semibold">{sale.invoiceNumber}<span className="block text-xs font-normal text-muted-foreground">{formatDate(sale.invoiceDate)}</span></td><td className="p-3">{sale.customerName}{sale.customerPhone && <span className="block text-xs text-muted-foreground">{sale.customerPhone}</span>}</td><td className="p-3">{sale.productName}</td><td className="p-3 font-mono font-bold">{sale.batchQuantity} ({sale.batchNo})</td><td className="p-3">{sale.invoiceLineQuantity}</td><td className="p-3">{sale.invoiceStatus}</td></tr>)}</tbody></table></div> : !traceLoading && !traceData?.genealogy.unlinkedInvoiceSales?.length && <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{t('common.batches.noLinkedSales')}</p>}
                    {tracePagination && tracePagination.totalPages > 1 && (
                      <div className="flex flex-col gap-2 rounded-lg border border-border p-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                        <span className="text-muted-foreground">
                          {t('common.batches.showingRiskCount', { shown: ((tracePage - 1) * tracePagination.limit) + 1, count: tracePagination.total })} {t('common.batches.customerSales')}
                        </span>
                        <div className="flex gap-2">
                          <Button
                            size="small"
                            variant="outlined"
                            disabled={traceLoading || tracePage <= 1}
                            onClick={() => traceBatch && void loadRecallTracePage(traceBatch, tracePage - 1)}
                          >
                            {t('common.previous')}
                          </Button>
                          <Button
                            size="small"
                            variant="outlined"
                            disabled={traceLoading || tracePage >= tracePagination.totalPages}
                            onClick={() => traceBatch && void loadRecallTracePage(traceBatch, tracePage + 1)}
                          >
                            {t('common.next')}
                          </Button>
                        </div>
                      </div>
                    )}
                    <p className="text-xs text-muted-foreground">{t('common.batches.traceTenantNote')}</p>
                  </>}
              <DialogFooter><Button variant="outlined" onClick={() => setTraceBatch(null)}>{t('common.batches.close')}</Button></DialogFooter>
            </DialogContent>
          </Dialog>
        </Box>
      </div>
    </Layout>
  );
}
