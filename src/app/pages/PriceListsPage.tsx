import { useEffect, useMemo, useState } from 'react';
import { BadgeCheck, Building2, Check, ChevronLeft, ChevronRight, CircleDollarSign, Loader2, Plus, Save, Search, Store, Tags } from 'lucide-react';
import { Layout } from '@/app/layout/Layout';
import { Button } from '@/app/components/ui/button';
import { Input } from '@/app/components/ui/input';
import { Label } from '@/app/components/ui/label';
import { toast } from 'sonner';
import { salesLegacyApi, type PriceListManagerData } from '@/lib/api';

const PRODUCT_PAGE_SIZE = 40;

function formatPrice(value: number) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(Number(value) || 0);
}

export default function PriceListsPage() {
  const [data, setData] = useState<PriceListManagerData | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [draftPrices, setDraftPrices] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [savingDetails, setSavingDetails] = useState(false);
  const [savingPrices, setSavingPrices] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [productSearch, setProductSearch] = useState('');
  const [productPage, setProductPage] = useState(0);

  const refresh = async (preferredId = selectedId) => {
    setLoading(true);
    setLoadError('');
    try {
      const response = await salesLegacyApi.getPriceListsForManagement();
      if (!response.success || !response.data) throw new Error('Could not load price lists.');
      setData(response.data);
      const nextId = response.data.priceLists.some((list) => list._id === preferredId)
        ? preferredId
        : response.data.priceLists[0]?._id || '';
      setSelectedId(nextId);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not load price lists.';
      setLoadError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh('');
  }, []);

  const selectedList = data?.priceLists.find((list) => list._id === selectedId);
  const savedPriceByProduct = useMemo(() => {
    const values: Record<string, string> = {};
    for (const item of data?.prices || []) {
      if (item.priceListId === selectedId) values[item.productId] = String(item.price);
    }
    return values;
  }, [data?.prices, selectedId]);

  const filteredProducts = useMemo(() => {
    const query = productSearch.trim().toLocaleLowerCase();
    const products = data?.products || [];
    if (!query) return products;
    return products.filter((product) => `${product.name} ${product.sku}`.toLocaleLowerCase().includes(query));
  }, [data?.products, productSearch]);
  const productPageCount = Math.max(1, Math.ceil(filteredProducts.length / PRODUCT_PAGE_SIZE));
  const visibleProducts = filteredProducts.slice(productPage * PRODUCT_PAGE_SIZE, (productPage + 1) * PRODUCT_PAGE_SIZE);
  const selectedPriceCount = (data?.prices || []).filter((item) => item.priceListId === selectedId).length;
  const hasUnsavedPrices = Boolean(data && selectedId && data.products.some((product) => (
    (draftPrices[product._id] || '').trim() !== (savedPriceByProduct[product._id] || '').trim()
  )));

  useEffect(() => {
    setProductPage(0);
  }, [productSearch, selectedId]);

  useEffect(() => {
    setDraftPrices(savedPriceByProduct);
    setName(selectedList?.name || '');
    setDescription(selectedList?.description || '');
  }, [savedPriceByProduct, selectedList?._id, selectedList?.name, selectedList?.description]);

  const createPriceList = async () => {
    const listName = newName.trim();
    if (listName.length < 2) return toast.error('Enter a price list name.');
    setCreating(true);
    try {
      const response = await salesLegacyApi.createPriceList({ name: listName, description: newDescription.trim() });
      if (!response.success || !response.data) throw new Error('Could not create the price list.');
      setNewName('');
      setNewDescription('');
      await refresh(response.data._id);
      toast.success('Price list created.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not create the price list.');
    } finally {
      setCreating(false);
    }
  };

  const saveDetails = async () => {
    if (!selectedList) return;
    setSavingDetails(true);
    try {
      const response = await salesLegacyApi.updatePriceList(selectedList._id, { name: name.trim(), description: description.trim() });
      if (!response.success) throw new Error('Could not update the price list.');
      await refresh(selectedList._id);
      toast.success('Price list details saved.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not update the price list.');
    } finally {
      setSavingDetails(false);
    }
  };

  const savePrices = async () => {
    if (!selectedList || !data || !hasUnsavedPrices) return;
    const items: Array<{ productId: string; price: number }> = [];
    for (const [productId, text] of Object.entries(draftPrices)) {
      if (text.trim() === '') continue;
      const price = Number(text);
      if (!Number.isFinite(price) || price < 0 || Math.abs(price * 10000 - Math.round(price * 10000)) > 0.00001) {
        toast.error('Prices must be non-negative numbers with at most four decimal places.');
        return;
      }
      items.push({ productId, price });
    }
    setSavingPrices(true);
    try {
      const response = await salesLegacyApi.savePriceListPrices(selectedList._id, items);
      if (!response.success) throw new Error('Could not save product prices.');
      await refresh(selectedList._id);
      toast.success('Product prices saved. Blank prices use each product’s standard selling price.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save product prices.');
    } finally {
      setSavingPrices(false);
    }
  };

  const assignPriceList = async (warehouseId: string, priceListId: string) => {
    try {
      const response = await salesLegacyApi.assignWarehousePriceList(warehouseId, priceListId || null);
      if (!response.success) throw new Error('Could not assign the price list.');
      setData((current) => current && ({
        ...current,
        warehouses: current.warehouses.map((warehouse) => warehouse._id === warehouseId
          ? { ...warehouse, priceListId: priceListId || null }
          : warehouse),
      }));
      toast.success('Warehouse price list updated.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not assign the price list.');
      await refresh();
    }
  };

  const pageEnd = Math.min((productPage + 1) * PRODUCT_PAGE_SIZE, filteredProducts.length);
  const pageStart = filteredProducts.length ? productPage * PRODUCT_PAGE_SIZE + 1 : 0;

  return (
    <Layout>
      <main className="mx-auto w-full max-w-7xl space-y-5 px-3 py-4 sm:space-y-6 sm:px-6 sm:py-6 lg:px-8">
        <header className="flex flex-col gap-5 rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex min-w-0 items-start gap-4">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary sm:h-14 sm:w-14">
              <Tags className="h-6 w-6 sm:h-7 sm:w-7" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">Pricing setup</p>
              <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Store price lists</h1>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
                Set prices by product, then assign a list to a warehouse. Blank prices use the product’s standard price.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-3 divide-x divide-border rounded-xl border border-border bg-background sm:min-w-[360px]">
            <div className="px-3 py-2.5 sm:px-4"><p className="text-lg font-bold tabular-nums">{data?.priceLists.length ?? '—'}</p><p className="text-[11px] text-muted-foreground">Price lists</p></div>
            <div className="px-3 py-2.5 sm:px-4"><p className="text-lg font-bold tabular-nums">{data?.warehouses.length ?? '—'}</p><p className="text-[11px] text-muted-foreground">Warehouses</p></div>
            <div className="px-3 py-2.5 sm:px-4"><p className="text-lg font-bold tabular-nums">{selectedPriceCount}</p><p className="text-[11px] text-muted-foreground">Custom prices</p></div>
          </div>
        </header>

        {loadError && (
          <div role="alert" className="flex flex-col gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
            <span>{loadError}</span>
            <Button variant="outline" onClick={() => void refresh()}>Try again</Button>
          </div>
        )}

        <section aria-labelledby="create-price-list-heading" className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
          <div className="mb-4 flex items-center gap-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-bold text-primary">1</span>
            <div>
              <h2 id="create-price-list-heading" className="font-bold">Create a price list</h2>
              <p className="text-xs text-muted-foreground">For example, a branch, customer group, or seasonal price set.</p>
            </div>
          </div>
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_auto] lg:items-end">
            <div className="min-w-0">
              <Label htmlFor="new-price-list">List name</Label>
              <Input id="new-price-list" value={newName} maxLength={120} onChange={(event) => setNewName(event.target.value)} placeholder="e.g. Main Pharmacy" />
            </div>
            <div className="min-w-0">
              <Label htmlFor="new-price-list-description">Description <span className="font-normal text-muted-foreground">(optional)</span></Label>
              <Input id="new-price-list-description" value={newDescription} maxLength={500} onChange={(event) => setNewDescription(event.target.value)} placeholder="What this list is for" />
            </div>
            <Button className="w-full lg:w-auto" onClick={() => void createPriceList()} disabled={creating || newName.trim().length < 2}>
              {creating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
              Create list
            </Button>
          </div>
        </section>

        <section aria-labelledby="warehouse-assignments-heading" className="rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5">
          <div className="mb-4 flex items-start gap-3">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-bold text-primary">2</span>
            <div className="min-w-0">
              <h2 id="warehouse-assignments-heading" className="font-bold">Warehouse assignments</h2>
              <p className="text-xs leading-5 text-muted-foreground">Select the default list for each warehouse. A Pharmacy branch profile can override this assignment.</p>
            </div>
          </div>
          {loading && !data ? (
            <div className="flex items-center gap-2 rounded-xl border border-dashed border-border p-5 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading warehouses and price lists…</div>
          ) : !data?.warehouses.length ? (
            <div className="rounded-xl border border-dashed border-border p-5 text-sm text-muted-foreground"><Building2 className="mb-2 h-5 w-5" />No active warehouses found.</div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {data.warehouses.map((warehouse) => (
                <div key={warehouse._id} className="grid min-w-0 gap-3 rounded-xl border border-border bg-background p-3 sm:p-4">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground"><Store className="h-4 w-4" /></span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{warehouse.name}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{warehouse.code}</p>
                    </div>
                  </div>
                  <label className="block min-w-0 text-xs font-semibold text-muted-foreground">
                    Assigned price list
                    <select
                      className="mt-1.5 h-10 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-sm font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      aria-label={`Price list for ${warehouse.name}`}
                      value={warehouse.priceListId || ''}
                      onChange={(event) => void assignPriceList(warehouse._id, event.target.value)}
                    >
                      <option value="">Use standard product prices</option>
                      {(data.priceLists || []).filter((list) => list.isActive).map((list) => <option key={list._id} value={list._id}>{list.name}</option>)}
                    </select>
                  </label>
                </div>
              ))}
            </div>
          )}
        </section>

        <section aria-labelledby="product-prices-heading" className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          <div className="border-b border-border p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-bold text-primary">3</span>
              <div className="min-w-0">
                <h2 id="product-prices-heading" className="font-bold">Product prices</h2>
                <p className="text-xs leading-5 text-muted-foreground">Choose a list and enter only the prices that should differ from standard pricing.</p>
              </div>
            </div>
          </div>

          {loading && !data ? (
            <div className="flex items-center gap-2 p-5 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading price lists…</div>
          ) : !data?.priceLists.length ? (
            <div className="p-6 text-center sm:p-10">
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-muted text-muted-foreground"><CircleDollarSign className="h-6 w-6" /></span>
              <h3 className="mt-3 font-semibold">Create your first price list</h3>
              <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">After creating one, you can add product prices and assign it to a warehouse or Pharmacy branch.</p>
            </div>
          ) : (
            <>
              <div className="grid gap-4 border-b border-border p-4 sm:p-5 lg:grid-cols-[minmax(200px,0.8fr)_minmax(0,1.6fr)] lg:items-end">
                <div className="min-w-0">
                  <Label htmlFor="selected-price-list">Price list</Label>
                  <select
                    id="selected-price-list"
                    className="mt-1.5 h-10 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    value={selectedId}
                    onChange={(event) => setSelectedId(event.target.value)}
                    disabled={loading || !data.priceLists.length}
                  >
                    {data.priceLists.map((list) => <option key={list._id} value={list._id}>{list.name}{!list.isActive ? ' (inactive)' : ''}</option>)}
                  </select>
                  {selectedList && <p className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground"><BadgeCheck className="h-3.5 w-3.5" />{selectedPriceCount} custom {selectedPriceCount === 1 ? 'price' : 'prices'}</p>}
                </div>
                <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                  <div className="min-w-0"><Label htmlFor="price-list-name">Name</Label><Input id="price-list-name" className="mt-1.5" value={name} onChange={(event) => setName(event.target.value)} disabled={!selectedList} /></div>
                  <div className="min-w-0"><Label htmlFor="price-list-description">Description</Label><Input id="price-list-description" className="mt-1.5" value={description} onChange={(event) => setDescription(event.target.value)} disabled={!selectedList} /></div>
                  <div className="sm:col-span-2">
                    <Button variant="outline" onClick={() => void saveDetails()} disabled={!selectedList || savingDetails || (name.trim() === selectedList.name && description.trim() === selectedList.description)}>
                      {savingDetails ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                      Save list details
                    </Button>
                  </div>
                </div>
              </div>

              {selectedList && data && (
                <div className="space-y-4 p-4 sm:p-5">
                  <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
                    <div className="min-w-0">
                      <h3 className="text-base font-bold">Prices for {selectedList.name}</h3>
                      <p className="mt-1 text-xs text-muted-foreground">Leave a price blank to use each product’s standard selling price.</p>
                    </div>
                    <div className="flex w-full flex-col gap-2 sm:flex-row xl:w-auto">
                      <label className="relative min-w-0 flex-1 xl:w-72 xl:flex-none">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input className="pl-9" aria-label="Search products" value={productSearch} onChange={(event) => setProductSearch(event.target.value)} placeholder="Search product or SKU" />
                      </label>
                      <Button className="w-full shrink-0 sm:w-auto" onClick={() => void savePrices()} disabled={savingPrices || !hasUnsavedPrices}>
                        {savingPrices ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : hasUnsavedPrices ? <Save className="mr-2 h-4 w-4" /> : <Check className="mr-2 h-4 w-4" />}
                        {savingPrices ? 'Saving prices…' : hasUnsavedPrices ? 'Save product prices' : 'Prices saved'}
                      </Button>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 rounded-xl border border-primary/15 bg-primary/5 px-3 py-2.5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
                    <span>Showing {pageStart}–{pageEnd} of {filteredProducts.length} products</span>
                    {hasUnsavedPrices && <span className="font-semibold text-amber-700 dark:text-amber-300">Unsaved price changes</span>}
                  </div>

                  {!filteredProducts.length ? (
                    <div className="rounded-xl border border-dashed border-border px-4 py-10 text-center">
                      <PackageSearchIcon />
                      <p className="mt-2 text-sm font-semibold">No matching products</p>
                      <p className="mt-1 text-xs text-muted-foreground">Try another product name or SKU.</p>
                    </div>
                  ) : (
                    <>
                      <div className="hidden overflow-x-auto rounded-xl border border-border lg:block">
                        <table className="w-full min-w-[760px] text-sm">
                          <thead className="bg-muted/60 text-xs uppercase tracking-wide text-muted-foreground">
                            <tr><th className="px-4 py-3 text-left">Product</th><th className="px-4 py-3 text-left">SKU</th><th className="px-4 py-3 text-right">Standard price</th><th className="px-4 py-3 text-left">Price in this list</th></tr>
                          </thead>
                          <tbody>
                            {visibleProducts.map((product) => (
                              <tr key={product._id} className="border-t border-border transition-colors hover:bg-muted/30">
                                <td className="px-4 py-3"><span className="font-semibold">{product.name}</span><span className="ml-2 text-xs text-muted-foreground">/{product.unit}</span></td>
                                <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{product.sku}</td>
                                <td className="px-4 py-3 text-right tabular-nums">{formatPrice(product.sellingPrice)}</td>
                                <td className="px-4 py-2.5">
                                  <Input className="h-9 w-40" type="number" min="0" step="0.0001" aria-label={`List price for ${product.name}`} value={draftPrices[product._id] ?? ''} onChange={(event) => setDraftPrices((current) => ({ ...current, [product._id]: event.target.value }))} placeholder="Standard" />
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2 lg:hidden">
                        {visibleProducts.map((product) => (
                          <article key={product._id} className="min-w-0 rounded-xl border border-border bg-background p-3.5">
                            <div className="flex min-w-0 items-start justify-between gap-3">
                              <div className="min-w-0">
                                <h4 className="break-words text-sm font-semibold leading-5">{product.name}</h4>
                                <p className="mt-1 font-mono text-[11px] text-muted-foreground">{product.sku} <span className="font-sans">· {product.unit}</span></p>
                              </div>
                              <span className="shrink-0 rounded-full bg-muted px-2 py-1 text-[10px] text-muted-foreground">Standard {formatPrice(product.sellingPrice)}</span>
                            </div>
                            <label className="mt-3 block text-xs font-semibold text-muted-foreground">
                              Price in this list
                              <Input className="mt-1.5 h-10" type="number" min="0" step="0.0001" aria-label={`List price for ${product.name}`} value={draftPrices[product._id] ?? ''} onChange={(event) => setDraftPrices((current) => ({ ...current, [product._id]: event.target.value }))} placeholder="Leave blank for standard" />
                            </label>
                          </article>
                        ))}
                      </div>

                      {productPageCount > 1 && (
                        <nav className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between" aria-label="Product price pages">
                          <p className="text-xs text-muted-foreground">Page {productPage + 1} of {productPageCount}</p>
                          <div className="flex gap-2">
                            <Button variant="outline" size="sm" onClick={() => setProductPage((page) => Math.max(0, page - 1))} disabled={productPage === 0}><ChevronLeft className="mr-1 h-4 w-4" />Previous</Button>
                            <Button variant="outline" size="sm" onClick={() => setProductPage((page) => Math.min(productPageCount - 1, page + 1))} disabled={productPage >= productPageCount - 1}>Next<ChevronRight className="ml-1 h-4 w-4" /></Button>
                          </div>
                        </nav>
                      )}
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      </main>
    </Layout>
  );
}

function PackageSearchIcon() {
  return <span className="mx-auto grid h-10 w-10 place-items-center rounded-xl bg-muted text-muted-foreground"><Search className="h-5 w-5" /></span>;
}
