import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Barcode, Heart, Loader2, PackageOpen, QrCode, RefreshCw, Search, Star } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/app/components/ui/button";
import { ProductImage } from "@/app/components/ProductImage";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/app/components/ui/dialog";
import BarcodeScanner from "@/app/components/BarcodeScanner";
import type { PosDeviceBinding } from "@/services/posAuthService";
import {
  getSupermarketTillCatalog,
  getSupermarketTillCategories,
  scanSupermarketTillProduct,
  setSupermarketTillFavorite,
  type SupermarketTillProduct,
} from "@/services/posAuthService";
interface SupermarketCatalogPanelProps {
  binding: PosDeviceBinding;
  sessionToken: string;
  warehouseId: string;
  canManageStoreFavorites: boolean;
  isOnline: boolean;
  offlineProducts: SupermarketTillProduct[];
  focusRequest: number;
  onAddProduct: (product: SupermarketTillProduct) => void;
}

type CatalogView = "ALL" | "STORE" | "CASHIER";

function messageFromError(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

function requiresManualWeight(product: SupermarketTillProduct): boolean {
  return /^(kg|g|gram|grams|kilogram|kilograms)$/i.test(String(product.unit || "").trim());
}

export default function SupermarketCatalogPanel({
  binding,
  sessionToken,
  warehouseId,
  canManageStoreFavorites,
  isOnline,
  offlineProducts,
  focusRequest,
  onAddProduct,
}: SupermarketCatalogPanelProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const scannerInput = useRef<HTMLInputElement>(null);
  const [view, setView] = useState<CatalogView>("ALL");
  const [categoryId, setCategoryId] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [catalogNotice, setCatalogNotice] = useState("");
  const [favoriteError, setFavoriteError] = useState("");
  const [now, setNow] = useState(Date.now);
  const [cameraScannerOpen, setCameraScannerOpen] = useState(false);
  const cameraScanHandled = useRef(false);
  const title = (key: string, defaultValue: string) => t(`supermarketTill.${key}`, { defaultValue });
  const catalogKey = ["supermarketCatalog", binding.companyId, binding.register.id, warehouseId, view, categoryId, searchTerm] as const;
  const catalogRootKey = ["supermarketCatalog", binding.companyId, binding.register.id, warehouseId] as const;

  const categoriesQuery = useQuery({
    queryKey: ["supermarketCategories", binding.companyId, binding.register.id, warehouseId],
    queryFn: () => getSupermarketTillCategories(binding, sessionToken, warehouseId),
    enabled: isOnline,
    retry: false,
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });

  const catalogQuery = useInfiniteQuery({
    queryKey: catalogKey,
    queryFn: ({ pageParam }) => getSupermarketTillCatalog(binding, sessionToken, {
      warehouseId,
      ...(searchTerm ? { search: searchTerm } : {}),
      ...(categoryId ? { categoryId } : {}),
      ...(view === "ALL" ? {} : { favoriteScope: view }),
      ...(typeof pageParam === "string" ? { cursor: pageParam } : {}),
      limit: 40,
    }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.pagination.hasMore
      ? lastPage.pagination.nextCursor || undefined
      : undefined,
    retry: false,
    staleTime: 10_000,
    refetchOnWindowFocus: true,
    enabled: isOnline,
  });

  const scanMutation = useMutation({
    mutationFn: (code: string) => scanSupermarketTillProduct(binding, sessionToken, code, warehouseId),
  });

  const favoriteMutation = useMutation({
    mutationFn: (input: { productId: string; scope: "STORE" | "CASHIER"; favorite: boolean }) =>
      setSupermarketTillFavorite(binding, sessionToken, input.productId, input.scope, input.favorite, warehouseId),
    onSuccess: () => {
      setFavoriteError("");
      void queryClient.invalidateQueries({ queryKey: catalogRootKey });
    },
    onError: (error) => setFavoriteError(messageFromError(error, title("favoriteSaveError", "Could not update this favorite."))),
  });

  const products = useMemo(
    () => {
      if (isOnline) return catalogQuery.data?.pages.flatMap((page) => page.products) || [];
      const term = searchTerm.trim().toLocaleLowerCase();
      return offlineProducts.filter((product) => !term || [
        product.name,
        product.sku,
        product.barcode || "",
        ...(product.alternateBarcodes || []),
      ].some((value) => value.toLocaleLowerCase().includes(term)));
    },
    [catalogQuery.data, isOnline, offlineProducts, searchTerm],
  );
  const catalogStale = Boolean(catalogQuery.data) && (
    (isOnline && catalogQuery.isError)
    || now - catalogQuery.dataUpdatedAt > 60_000
  );

  useEffect(() => {
    scannerInput.current?.focus();
  }, [focusRequest]);

  useEffect(() => {
    if (!catalogQuery.data) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, [Boolean(catalogQuery.data)]);

  function chooseView(nextView: CatalogView) {
    setView(nextView);
    setCategoryId("");
    setSearchInput("");
    setSearchTerm("");
    setCatalogNotice("");
    scannerInput.current?.focus();
  }

  function chooseCategory(nextCategoryId: string) {
    setView("ALL");
    setCategoryId(nextCategoryId);
    setCatalogNotice("");
  }

  async function submitScan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await lookupCode(searchInput);
  }

  async function lookupCode(rawCode: string) {
    const code = rawCode.trim();
    if (!code) return;
    setCatalogNotice("");
    setFavoriteError("");
    if (!isOnline) {
      const normalizedCode = code.toLocaleLowerCase();
      const matches = offlineProducts.filter((product) => [
        product.sku,
        product.barcode || "",
        ...(product.alternateBarcodes || []),
      ].some((value) => value.trim().toLocaleLowerCase() === normalizedCode));
      if (matches.length === 1 && matches[0].isAvailable && matches[0].sellingPrice > 0) {
        onAddProduct(matches[0]);
        setCatalogNotice(title("offlineProductAdded", "Product found in the signed offline catalog and added."));
      } else {
        setCatalogNotice(matches.length > 1
          ? title("duplicateBarcode", "More than one product uses this exact code. Choose the correct product from the results.")
          : title("offlineCatalogLookup", "Showing matches from the signed offline catalog. Products not in this snapshot cannot be sold."));
      }
      setSearchTerm(code);
      setSearchInput("");
      scannerInput.current?.focus();
      return;
    }
    try {
      const result = await scanMutation.mutateAsync(code);
      if (result.products.length > 1) {
        setCatalogNotice(title("duplicateBarcode", "More than one product uses this exact code. Choose the correct product from the results."));
        setView("ALL");
        setCategoryId("");
        setSearchTerm(code);
      } else if (result.products.length === 1) {
        const [product] = result.products;
        setView("ALL");
        setCategoryId("");
        setSearchTerm(code);
        if (!product.isAvailable) {
          setCatalogNotice(title("productOutOfStock", "This product is out of stock at this store and was not added."));
        } else if (!(product.sellingPrice > 0)) {
          setCatalogNotice(title("productPriceMissing", "This product has no valid selling price and was not added."));
        } else {
          onAddProduct(product);
          setCatalogNotice(requiresManualWeight(product)
            ? title("manualWeightPrompt", "Weigh externally, then enter the measured quantity.")
            : title("productAdded", "Product added to the basket."));
        }
      } else {
        setView("ALL");
        setCategoryId("");
        setSearchTerm(code);
        setCatalogNotice(title("codeNotFound", "No exact barcode or SKU match. Showing text search results instead."));
      }
    } catch (error) {
      setCatalogNotice(messageFromError(error, title("scanFailed", "The code could not be checked. Try again before adding an item.")));
    } finally {
      setSearchInput("");
      scannerInput.current?.focus();
    }
  }

  function handleCameraScan(code: string) {
    if (cameraScanHandled.current) return;
    cameraScanHandled.current = true;
    setCameraScannerOpen(false);
    void lookupCode(code);
  }

  function toggleFavorite(product: SupermarketTillProduct, scope: "STORE" | "CASHIER") {
    if (!isOnline) {
      setFavoriteError(title("offlineFavoritesUnavailable", "Favorites can only be changed while connected."));
      return;
    }
    const current = scope === "STORE"
      ? product.supermarketFavorites.store
      : product.supermarketFavorites.personal;
    favoriteMutation.mutate({ productId: product._id, scope, favorite: !current });
  }

  function addProductFromTile(product: SupermarketTillProduct) {
    onAddProduct(product);
    setCatalogNotice(requiresManualWeight(product)
      ? title("manualWeightPrompt", "Weigh externally, then enter the measured quantity.")
      : title("productAdded", "Product added to the basket."));
    scannerInput.current?.focus();
  }

  return (
    <>
      <aside className="supermarket-till-sidebar min-h-0 overflow-y-auto rounded-t-none rounded-b-2xl border border-t-0 border-sidebar-border bg-sidebar p-4 text-sidebar-foreground shadow-sm" aria-label={title("categories", "Categories")}>
        <h2 className="text-sm font-bold">{title("categories", "Categories")}</h2>
        {!isOnline && <p className="mt-2 text-xs text-sidebar-foreground/80">{title("offlineCatalogNotice", "Offline mode shows only products in the signed snapshot.")}</p>}
        <div className="mt-4 space-y-2">
          <Button
            type="button"
            variant="ghost"
            className={`min-h-11 w-full justify-start rounded-xl text-sidebar-foreground ${view === "ALL" && !categoryId ? "!bg-sidebar-accent !text-sidebar-foreground" : "hover:!bg-sidebar-accent hover:!text-sidebar-foreground"}`}
            disabled={!isOnline}
            aria-pressed={view === "ALL" && !categoryId}
            onClick={() => chooseView("ALL")}
          >
            {title("allProducts", "All products")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className={`min-h-11 w-full justify-start rounded-xl text-sidebar-foreground ${view === "STORE" ? "!bg-sidebar-accent !text-sidebar-foreground" : "hover:!bg-sidebar-accent hover:!text-sidebar-foreground"}`}
            disabled={!isOnline}
            aria-pressed={view === "STORE"}
            onClick={() => chooseView("STORE")}
          >
            <Star className="mr-2 h-4 w-4" aria-hidden="true" />
            {title("storeFavorites", "Store favorites")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className={`min-h-11 w-full justify-start rounded-xl text-sidebar-foreground ${view === "CASHIER" ? "!bg-sidebar-accent !text-sidebar-foreground" : "hover:!bg-sidebar-accent hover:!text-sidebar-foreground"}`}
            disabled={!isOnline}
            aria-pressed={view === "CASHIER"}
            onClick={() => chooseView("CASHIER")}
          >
            <Heart className="mr-2 h-4 w-4" aria-hidden="true" />
            {title("myFavorites", "My favorites")}
          </Button>
        </div>
        {isOnline && view === "ALL" && (
          <div className="mt-6 border-t border-sidebar-border pt-4">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-sidebar-foreground/80">{title("productCategories", "Product categories")}</h3>
            {categoriesQuery.isPending && <p className="mt-3 text-xs text-sidebar-foreground/80" role="status">{title("loadingCategories", "Loading categories…")}</p>}
            {categoriesQuery.isError && (
              <div className="mt-3 space-y-2">
                <p className="text-xs text-destructive">{messageFromError(categoriesQuery.error, title("categoryLoadError", "Categories could not be loaded."))}</p>
                <Button type="button" variant="outline" size="sm" onClick={() => void categoriesQuery.refetch()}>
                  {title("retry", "Retry")}
                </Button>
              </div>
            )}
            {categoriesQuery.data && (
              <div className="mt-3 max-h-[34vh] space-y-1 overflow-y-auto">
                {categoriesQuery.data.map((category) => (
                  <Button
                    key={category.id}
                    type="button"
                    variant="ghost"
                    className={`min-h-10 w-full justify-start rounded-lg text-left text-sm text-sidebar-foreground ${categoryId === category.id ? "!bg-sidebar-accent !text-sidebar-foreground" : "hover:!bg-sidebar-accent hover:!text-sidebar-foreground"}`}
                    aria-pressed={categoryId === category.id}
                    onClick={() => chooseCategory(category.id)}
                  >
                    {category.name}
                  </Button>
                ))}
                {!categoriesQuery.data.length && <p className="text-xs text-sidebar-foreground/80">{title("noCategories", "No active product categories.")}</p>}
              </div>
            )}
          </div>
        )}
      </aside>

      <section className="flex min-h-0 min-w-0 flex-col rounded-2xl border border-border bg-card p-4 shadow-sm sm:p-5" aria-label={title("catalog", "Product catalog")}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-bold">{title("scanOrSearch", "Scan or search")}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{title("scanHelp", "Scan a barcode or search by product name or SKU.")}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-10"
              onClick={() => {
                cameraScanHandled.current = false;
                setCameraScannerOpen(true);
              }}
            >
              <QrCode className="mr-2 h-4 w-4" aria-hidden="true" />
              {title("scanWithCamera", "Scan with camera")}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-10"
              onClick={() => void catalogQuery.refetch()}
              disabled={catalogQuery.isFetching}
            >
              {catalogQuery.isFetching ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />}
              {title("refreshCatalog", "Refresh catalog")}
            </Button>
          </div>
        </div>

        <form className="mt-4 flex gap-2" onSubmit={(event) => void submitScan(event)}>
          <label className="sr-only" htmlFor="supermarket-product-search">{title("scanOrSearch", "Scan or search")}</label>
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-input bg-background px-3 focus-within:ring-2 focus-within:ring-ring">
            <Barcode className="h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
            <input
              ref={scannerInput}
              id="supermarket-product-search"
              type="search"
              autoComplete="off"
              autoFocus
              className="min-h-12 min-w-0 flex-1 bg-transparent text-sm outline-none"
              placeholder={title("searchPlaceholder", "Scan barcode or enter product name / SKU")}
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
            />
            {searchInput && (
              <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            )}
          </div>
          <Button type="submit" className="min-h-12 bg-emerald-700 px-4 text-white hover:bg-emerald-800" disabled={scanMutation.isPending}>
            {scanMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-label={title("searching", "Searching")} /> : title("search", "Search")}
          </Button>
        </form>

        {catalogNotice && <p className="mt-3 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-900 dark:text-amber-200" role="status">{catalogNotice}</p>}
        {favoriteError && <p className="mt-3 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">{favoriteError}</p>}
        {catalogStale && (
          <p className="mt-3 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-900 dark:text-amber-200" role="alert">
            {title("staleCatalog", "Catalog refresh failed. These results may be outdated; refresh successfully before adding products.")}
          </p>
        )}

        <div className="mt-4 min-h-0 flex-1">
          {isOnline && catalogQuery.isPending && (
            <div className="grid min-h-48 place-items-center rounded-xl border border-dashed border-border text-sm text-muted-foreground" role="status">
              <span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />{title("loadingProducts", "Loading products…")}</span>
            </div>
          )}
          {isOnline && catalogQuery.isError && !catalogQuery.data && (
            <div className="grid min-h-48 place-items-center rounded-xl border border-dashed border-border p-5 text-center" role="alert">
              <div>
                <p className="text-sm text-destructive">{messageFromError(catalogQuery.error, title("catalogLoadError", "The catalog could not be loaded."))}</p>
                <Button type="button" variant="outline" className="mt-3 min-h-10" onClick={() => void catalogQuery.refetch()}>
                  {title("retry", "Retry")}
                </Button>
              </div>
            </div>
          )}
          {((isOnline && catalogQuery.data) || !isOnline) && !products.length && (
            <div className="grid min-h-48 place-items-center rounded-xl border border-dashed border-border p-5 text-center">
              <div>
                <PackageOpen className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden="true" />
                <p className="mt-2 text-sm font-medium">{title("noProducts", "No products found.")}</p>
                <p className="mt-1 text-xs text-muted-foreground">{title("tryAnotherSearch", "Try another search or choose a different category.")}</p>
              </div>
            </div>
          )}
          {products.length > 0 && (
            <div className="grid h-full min-h-0 grid-cols-2 content-start gap-3 overflow-y-auto pr-1 sm:grid-cols-3 lg:grid-cols-5 2xl:grid-cols-6">
              {products.map((product) => {
                const otherStoreStock = (product.warehouseAvailability || [])
                  .filter((warehouse) => warehouse.warehouseId !== warehouseId && warehouse.available > 0);
                const canAdd = product.isAvailable
                  && product.sellingPrice > 0
                  && (isOnline
                    ? !catalogStale && !catalogQuery.isFetching
                    : product.offlineSellable !== false && product.trackingType !== "serial");
                return (
                  <article key={product._id} className="relative aspect-square min-w-0">
                    <button
                      type="button"
                      className="absolute inset-0 z-0 rounded-xl border border-border bg-background text-foreground transition-colors hover:border-primary/60 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-70"
                      disabled={!canAdd}
                      aria-label={`${title("addItem", "Add item")}: ${product.name}`}
                      onClick={() => addProductFromTile(product)}
                    />
                    <div className="pointer-events-none absolute inset-0 z-10 flex flex-col rounded-xl p-2.5">
                      <div className="flex min-w-0 items-start justify-between gap-1">
                        <div className="min-w-0">
                          <h3 className="line-clamp-2 text-sm font-semibold">{product.name}</h3>
                          <p className="mt-0.5 truncate text-xs text-muted-foreground">{product.sku}{product.barcode ? ` · ${product.barcode}` : ""}</p>
                        </div>
                        <div className="pointer-events-auto flex shrink-0 gap-0.5">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            aria-label={product.supermarketFavorites.personal ? title("removePersonalFavorite", "Remove from my favorites") : title("addPersonalFavorite", "Add to my favorites")}
                            aria-pressed={product.supermarketFavorites.personal}
                            onClick={() => toggleFavorite(product, "CASHIER")}
                            disabled={favoriteMutation.isPending}
                          >
                            <Heart className={`h-4 w-4 ${product.supermarketFavorites.personal ? "fill-rose-500 text-rose-500" : ""}`} aria-hidden="true" />
                          </Button>
                          {canManageStoreFavorites && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8"
                              aria-label={product.supermarketFavorites.store ? title("removeStoreFavorite", "Remove from store favorites") : title("addStoreFavorite", "Add to store favorites")}
                              aria-pressed={product.supermarketFavorites.store}
                              onClick={() => toggleFavorite(product, "STORE")}
                              disabled={favoriteMutation.isPending}
                            >
                              <Star className={`h-4 w-4 ${product.supermarketFavorites.store ? "fill-amber-500 text-amber-500" : ""}`} aria-hidden="true" />
                            </Button>
                          )}
                        </div>
                      </div>
                      <ProductImage
                        src={product.imageUrls?.find((url) => typeof url === "string" && url.trim())?.trim() || product.imageUrl}
                        alt={product.name}
                        className="my-2 min-h-0 w-full flex-1 rounded-lg"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold">{product.sellingPrice.toLocaleString()} <span className="text-xs font-medium text-muted-foreground">RWF / {product.unit}</span></p>
                        <p className={`mt-1 text-sm ${product.isAvailable ? "text-emerald-700 dark:text-emerald-300" : "text-destructive"}`}>
                          {product.isAvailable
                            ? `${title("inStock", "In stock")}: ${product.currentStock} ${product.unit}`
                            : title("outOfStock", "Out of stock")}
                        </p>
                        {!product.isAvailable && otherStoreStock.length > 0 && (
                          <p
                            className="mt-1 line-clamp-2 text-[11px] text-muted-foreground"
                            title={otherStoreStock.map((warehouse) => `${warehouse.warehouseName}: ${warehouse.available} ${product.unit}`).join(", ")}
                          >
                            {title("availableAtOtherStores", "Stock at other stores")}: {otherStoreStock.map((warehouse) => `${warehouse.warehouseName}: ${warehouse.available} ${product.unit}`).join(", ")}
                          </p>
                        )}
                        {!(product.sellingPrice > 0) && <p className="mt-1 text-xs text-destructive">{title("priceUnavailable", "Price unavailable")}</p>}
                        {!isOnline && (product.offlineSellable === false || product.trackingType === "serial") && <p className="mt-1 text-xs text-amber-800 dark:text-amber-200">{title("onlineOnlyProduct", "Online checkout required")}</p>}
                        {requiresManualWeight(product) && <p className="mt-1 line-clamp-2 text-xs text-amber-800 dark:text-amber-200">{title("weighedItem", "Weighed item — quantity entry required")}</p>}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          {isOnline && catalogQuery.hasNextPage && (
            <div className="mt-3 text-center">
              <Button type="button" variant="outline" className="min-h-10" disabled={catalogQuery.isFetchingNextPage} onClick={() => void catalogQuery.fetchNextPage()}>
                {catalogQuery.isFetchingNextPage ? title("loadingMore", "Loading more…") : title("loadMore", "Load more products")}
              </Button>
            </div>
          )}
        </div>

        <p className="mt-3 text-xs text-muted-foreground">{title("manualWeighingNote", "Weigh goods on the shop's scale, then enter the measured quantity here. No scale is connected to this till.")}</p>

      </section>
      <Dialog
        open={cameraScannerOpen}
        onOpenChange={(open) => {
          setCameraScannerOpen(open);
          if (!open) scannerInput.current?.focus();
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{title("cameraScannerTitle", "Scan product barcode")}</DialogTitle>
            <DialogDescription>{title("cameraScannerDescription", "Point the camera at a product barcode. The exact code will be checked against this store before adding it.")}</DialogDescription>
          </DialogHeader>
          <BarcodeScanner onScan={handleCameraScan} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCameraScannerOpen(false)}>
              {title("closeScanner", "Close scanner")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
