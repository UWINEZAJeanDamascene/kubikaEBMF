import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChefHat, CircleCheck, ExternalLink, Flame, Loader2, Plus, Search, Settings2, Star, Utensils, X } from "lucide-react";
import { Link, Navigate } from "react-router";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Layout } from "@/app/layout/Layout";
import { useCurrency } from "@/contexts/CurrencyContext";
import { useAuthStore } from "@/store/authStore";
import { useRestaurantConfiguration } from "@/app/pos-auth/useRestaurantConfiguration";
import { getPosDeviceId } from "@/app/pages/sales-legacy/posDeviceBridge";
import {
  getRestaurantDeviceOfflineValue,
  saveRestaurantDeviceOfflineValue,
} from "./restaurantOfflineCache";
import {
  createRestaurantFloorArea,
  createRestaurantCourse,
  createRestaurantMenuCategory,
  createRestaurantMenuItem,
  createRestaurantModifierGroup,
  createRestaurantTable,
  bulkAssignRestaurantCategoryClassification,
  getRestaurantSetup,
  updateRestaurantFloorArea,
  updateRestaurantCourse,
  updateRestaurantMenuCategory,
  updateRestaurantMenuItem,
  updateRestaurantModifierGroup,
  updateRestaurantInventorySettings,
  updateRestaurantTable,
  type RestaurantFloorArea,
  type RestaurantFloorTable,
  type RestaurantMenuItem,
  type RestaurantModifierGroup,
  type RestaurantPreparationStation,
  type RestaurantSetup,
} from "@/services/posAuthService";

type SetupTab = "menu" | "stations" | "floor";
type RecipeIngredientDraft = { productId: string; quantity: string; unitCode: string };
type MenuVariantDraft = {
  name: string;
  price: string;
  displayOrder: number;
  isAvailable: boolean;
  recipeIngredients: RecipeIngredientDraft[];
};
type ComboGroupDraft = {
  name: string;
  minSelections: number;
  maxSelections: number;
  options: Array<{ menuItemId: string; quantity: string }>;
};
type PromotionDraft = {
  id?: string;
  name: string;
  kind: "fixed_price" | "percent";
  value: string;
  weekdays: number[];
  startTime: string;
  endTime: string;
  isEnabled: boolean;
  startsAt: string | null;
  endsAt: string | null;
};

type ModifierOptionDraft = {
  id?: string;
  name: string;
  priceDelta: string;
  sortOrder: number;
  isActive: boolean;
  stockEffects: Array<{
    productId: string;
    effectType: "consume" | "remove";
    quantity: string;
    unitCode: string;
  }>;
};

const fieldClass = "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-60";
const cardClass = "min-w-0 rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-sm sm:p-5";
const mutedClass = "text-sm text-muted-foreground";
const primaryButtonClass = "inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:opacity-90 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60";
const secondaryButtonClass = "inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground transition hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary disabled:cursor-not-allowed disabled:opacity-60";

function priceText(value: string | number, formatCurrency: (amount: number) => string) {
  const amount = Number(value);
  return Number.isFinite(amount) ? formatCurrency(amount) : String(value);
}

function activeMenuItems(setup: RestaurantSetup | undefined) {
  return setup?.menuItems || [];
}

function minuteOfDay(value: string) {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function validTimeOfDay(value: string) {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return false;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return (hours < 24 && minutes < 60) || (hours === 24 && minutes === 0);
}

function timeOfDay(value: number) {
  return `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
}

async function setupCacheKey(search: string) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(search)));
  const token = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `setup-${token}`;
}

function selectedAssignments(
  groups: RestaurantModifierGroup[],
  selection: Record<string, boolean>,
) {
  return groups
    .filter((group) => group.isActive && selection[group.id])
    .map((group, index) => ({
      modifierGroupId: group.id,
      sortOrder: index,
    }));
}

function SetupTabButton({
  active,
  children,
  onClick,
}: {
  active: boolean;
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`rounded-lg px-4 py-2.5 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-cyan-600 ${
        active
          ? "bg-primary text-primary-foreground shadow-sm"
          : "text-muted-foreground hover:bg-muted hover:text-foreground"
      }`}
    >
      {children}
    </button>
  );
}

export default function RestaurantSetupPage() {
  const { t } = useTranslation();
  const { formatCurrency } = useCurrency();
  const queryClient = useQueryClient();
  const accessToken = useAuthStore((state) => state.accessToken || "");
  const companyId = useAuthStore((state) => state.activeCompanyId || "");
  const restaurantConfiguration = useRestaurantConfiguration();
  const [networkAvailable, setNetworkAvailable] = useState(() => (
    typeof navigator === "undefined" || navigator.onLine
  ));
  const [offlineSetupSavedAt, setOfflineSetupSavedAt] = useState<string | null>(null);
  const [offlineSetupCacheError, setOfflineSetupCacheError] = useState("");
  const [activeTab, setActiveTab] = useState<SetupTab>("menu");
  const [productSearchInput, setProductSearchInput] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const [favoriteRegisterId, setFavoriteRegisterId] = useState("");
  const [menuCategoryName, setMenuCategoryName] = useState("");
  const [menuCategoryId, setMenuCategoryId] = useState("");
  const [courseName, setCourseName] = useState("");
  const [menuName, setMenuName] = useState("");
  const [menuDescription, setMenuDescription] = useState("");
  const [productId, setProductId] = useState("");
  const [stationId, setStationId] = useState("none");
  const [prepTimeMinutes, setPrepTimeMinutes] = useState("");
  const [serviceChargeExempt, setServiceChargeExempt] = useState(false);
  const [stockMode, setStockMode] = useState<"none" | "recipe" | "goods">("none");
  const [restaurantPrice, setRestaurantPrice] = useState("");
  const [restaurantTaxRateId, setRestaurantTaxRateId] = useState("");
  const [classification, setClassification] = useState<"" | "goods" | "service">("");
  const [bulkClassificationCategoryId, setBulkClassificationCategoryId] = useState("");
  const [bulkClassification, setBulkClassification] = useState<"goods" | "service">("goods");
  const [barMeasureEnabled, setBarMeasureEnabled] = useState(false);
  const [barStockProductId, setBarStockProductId] = useState("");
  const [barPurchaseUnitCode, setBarPurchaseUnitCode] = useState("");
  const [barServingVolume, setBarServingVolume] = useState("");
  const [barMeasureName, setBarMeasureName] = useState("");
  const [recipeDrafts, setRecipeDrafts] = useState<RecipeIngredientDraft[]>([]);
  const [variantDrafts, setVariantDrafts] = useState<MenuVariantDraft[]>([]);
  const [comboGroupDrafts, setComboGroupDrafts] = useState<ComboGroupDraft[]>([]);
  const [promotionDrafts, setPromotionDrafts] = useState<PromotionDraft[]>([]);
  const [modifierSelection, setModifierSelection] = useState<Record<string, boolean>>({});
  const [editingMenuItem, setEditingMenuItem] = useState<RestaurantMenuItem | null>(null);
  const [groupName, setGroupName] = useState("");
  const [groupSelectionMode, setGroupSelectionMode] = useState<"single" | "multiple">("single");
  const [groupRequired, setGroupRequired] = useState(false);
  const [optionDrafts, setOptionDrafts] = useState<ModifierOptionDraft[]>([
    { name: "", priceDelta: "0", sortOrder: 0, isActive: true, stockEffects: [] },
  ]);
  const [editingGroup, setEditingGroup] = useState<RestaurantModifierGroup | null>(null);
  const [areaName, setAreaName] = useState("");
  const [tableDraft, setTableDraft] = useState<Record<string, { name: string; seats: string }>>({});
  const [editingArea, setEditingArea] = useState<{ id: string; name: string } | null>(null);
  const [editingTable, setEditingTable] = useState<{ id: string; name: string; seats: string } | null>(null);

  useEffect(() => {
    const updateNetworkState = () => setNetworkAvailable(
      typeof navigator === "undefined" || navigator.onLine,
    );
    window.addEventListener("online", updateNetworkState);
    window.addEventListener("offline", updateNetworkState);
    return () => {
      window.removeEventListener("online", updateNetworkState);
      window.removeEventListener("offline", updateNetworkState);
    };
  }, []);

  const setupDeviceId = companyId ? getPosDeviceId(companyId) : "";
  const setupQuery = useQuery({
    queryKey: ["restaurantSetup", companyId, productSearch],
    queryFn: async () => {
      const cacheKey = await setupCacheKey(productSearch);
      if (!networkAvailable) {
        const cached = await getRestaurantDeviceOfflineValue<RestaurantSetup>(
          companyId,
          setupDeviceId,
          "admin",
          cacheKey,
        );
        if (!cached) {
          throw new Error(t("restaurantSetup.offlineDataUnavailable", {
            defaultValue: "No saved Restaurant setup data is available on this device.",
          }));
        }
        setOfflineSetupSavedAt(cached.savedAt);
        setOfflineSetupCacheError("");
        return cached.value;
      }
      const result = await getRestaurantSetup(accessToken, companyId, productSearch);
      try {
        await saveRestaurantDeviceOfflineValue(
          companyId,
          setupDeviceId,
          "admin",
          cacheKey,
          result,
        );
        setOfflineSetupSavedAt(new Date().toISOString());
        setOfflineSetupCacheError("");
      } catch (cacheError: unknown) {
        setOfflineSetupCacheError(cacheError instanceof Error
          ? cacheError.message
          : "Restaurant setup could not be cached for offline use.");
      }
      return result;
    },
    enabled: Boolean(accessToken && companyId && (restaurantConfiguration.data || !networkAvailable)),
  });
  useEffect(() => {
    if (networkAvailable && accessToken && companyId && restaurantConfiguration.data) {
      void setupQuery.refetch();
    }
  }, [accessToken, companyId, networkAvailable, restaurantConfiguration.data, setupQuery.refetch]);
  const mutation = useMutation<unknown, Error, () => Promise<unknown>>({
    mutationFn: (operation) => operation(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["restaurantSetup", companyId] }),
  });
  const setup = setupQuery.data;
  const restaurantRegisters = setup?.restaurantRegisters || [];
  useEffect(() => {
    if (!restaurantRegisters.some((register) => register.id === favoriteRegisterId)) {
      setFavoriteRegisterId(restaurantRegisters[0]?.id || "");
    }
  }, [favoriteRegisterId, restaurantRegisters]);
  const activeCategories = useMemo(
    () => setup?.categories.filter((category) => category.isEnabled) || [],
    [setup?.categories],
  );
  const activeProductCategories = useMemo(
    () => setup?.productCategories.filter((category) => category.isActive) || [],
    [setup?.productCategories],
  );
  const activeGroups = useMemo(
    () => setup?.modifierGroups.filter((group) => group.isActive) || [],
    [setup?.modifierGroups],
  );
  const activeStations = useMemo(
    () => setup?.stations.filter((station) => station.isActive) || [],
    [setup?.stations],
  );
  const selectedProduct = setup?.products.find((product) => product.id === productId);
  const displayedProduct = selectedProduct || editingMenuItem?.product;
  const eligibleProducts = setup?.products || [];
  const stockProducts = setup?.products.filter((product) => product.isStockable) || [];
  const selectedBarProduct = stockProducts.find((product) => product.id === barStockProductId);
  const menuCount = activeMenuItems(setup).length;
  const tableCount = setup?.areas.reduce((count, area) => count + area.tables.length, 0) || 0;
  const tableStateLabel = (state: string) => {
    const labels: Record<string, string> = {
      free: t("restaurantSetup.tableFree"),
      occupied: t("restaurantSetup.tableOccupied"),
      bill_printed: t("restaurantSetup.tableBillPrinted"),
      needs_attention: t("restaurantSetup.tableNeedsAttention"),
      merged: t("restaurantSetup.tableMerged"),
    };
    return labels[state] || state;
  };

  const runSave = async (operation: () => Promise<unknown>, successMessage = t("restaurantSetup.saved")) => {
    if (!networkAvailable) {
      toast.error(t("restaurantSetup.offlineReadOnly", {
        defaultValue: "Setup changes require a connection. The saved setup shown here is read-only.",
      }));
      return false;
    }
    try {
      await mutation.mutateAsync(operation);
      toast.success(successMessage);
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : t("restaurantSetup.saveFailed"));
      return false;
    }
  };

  const submitCategory = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = menuCategoryName.trim();
    if (!name) return;
    const saved = await runSave(() => createRestaurantMenuCategory({ name }, accessToken, companyId));
    if (saved) setMenuCategoryName("");
  };

  const submitCourse = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = courseName.trim();
    if (!name) return;
    const saved = await runSave(() => createRestaurantCourse(
      { name, sortOrder: setup?.courses.length || 0 },
      accessToken,
      companyId,
    ));
    if (saved) setCourseName("");
  };

  const updateCourse = async (event: FormEvent<HTMLFormElement>, courseId: string) => {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("name") || "").trim();
    if (!name) return toast.error(t("restaurantSetup.courseNameRequired", { defaultValue: "Enter a course name." }));
    await runSave(() => updateRestaurantCourse(courseId, { name }, accessToken, companyId));
  };

  const resetMenuItemForm = () => {
    setProductId("");
    setStationId("none");
    setPrepTimeMinutes("");
    setMenuName("");
    setMenuDescription("");
    setServiceChargeExempt(false);
    setStockMode("none");
    setRestaurantPrice("");
    setRestaurantTaxRateId("");
    setClassification("");
    setMenuCategoryId("");
    setBarMeasureEnabled(false);
    setBarStockProductId("");
    setBarPurchaseUnitCode("");
    setBarServingVolume("");
    setBarMeasureName("");
    setRecipeDrafts([]);
    setVariantDrafts([]);
    setComboGroupDrafts([]);
    setPromotionDrafts([]);
    setModifierSelection({});
    setEditingMenuItem(null);
  };

  const editMenuItem = (item: RestaurantMenuItem) => {
    setEditingMenuItem(item);
    setProductId(item.productId);
    setMenuCategoryId(item.menuCategoryId);
    setMenuName(item.menuName || "");
    setMenuDescription(item.menuDescription || "");
    setStationId(item.stationId || "none");
    setPrepTimeMinutes(item.prepTimeMinutes == null ? "" : String(item.prepTimeMinutes));
    setServiceChargeExempt(item.serviceChargeExempt);
    setStockMode(item.stockMode || "none");
    setRestaurantPrice(item.restaurantPrice || "");
    setRestaurantTaxRateId(item.restaurantTaxRateId || "");
    setClassification(item.classification || "");
    setBarMeasureEnabled(Boolean(item.barMeasure));
    setBarStockProductId(item.barMeasure?.stockProductId || "");
    setBarPurchaseUnitCode(item.barMeasure?.purchaseUnitCode || "");
    setBarServingVolume(item.barMeasure?.servingVolume == null ? "" : String(item.barMeasure.servingVolume));
    setBarMeasureName(item.barMeasure?.measureName || "");
    setRecipeDrafts(item.recipeIngredients.map((ingredient) => ({
      productId: ingredient.productId,
      quantity: ingredient.quantity,
      unitCode: ingredient.unitCode,
    })));
    setVariantDrafts(item.variants.map((variant) => ({
      name: variant.name,
      price: variant.price,
      displayOrder: variant.displayOrder,
      isAvailable: variant.isAvailable,
      recipeIngredients: variant.recipeIngredients.map((ingredient) => ({
        productId: ingredient.productId,
        quantity: ingredient.quantity,
        unitCode: ingredient.unitCode,
      })),
    })));
    setComboGroupDrafts(item.comboGroups.map((group) => ({
      name: group.name,
      minSelections: group.minSelections,
      maxSelections: group.maxSelections,
      options: group.options.map((option) => ({
        menuItemId: option.menuItemId,
        quantity: option.quantity,
      })),
    })));
    setPromotionDrafts(item.promotions.map((promotion) => ({
      id: promotion.id,
      name: promotion.name,
      kind: promotion.kind,
      value: String(promotion.value),
      weekdays: promotion.weekdays,
      startTime: timeOfDay(promotion.startMinute),
      endTime: timeOfDay(promotion.endMinute),
      isEnabled: promotion.isEnabled,
      startsAt: promotion.startsAt,
      endsAt: promotion.endsAt,
    })));
    setModifierSelection(Object.fromEntries(item.modifierGroups.map((assignment) => [
      assignment.modifierGroupId,
      true,
    ])));
  };

  const submitMenuItem = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingMenuItem && !selectedProduct) return toast.error(t("restaurantSetup.chooseProduct"));
    if (!menuCategoryId) return toast.error(t("restaurantSetup.chooseMenuSection"));
    const hasRecipe = recipeDrafts.length > 0;
    if (stockMode === "recipe" && !hasRecipe) return toast.error(t("restaurantSetup.recipeRequired"));
    if (hasRecipe && stockMode !== "recipe") return toast.error(t("restaurantSetup.recipeStockModeRequired"));
    if (barMeasureEnabled && !selectedBarProduct) return toast.error(t("restaurantSetup.chooseBarStock"));
    if (barMeasureEnabled && !selectedBarProduct?.purchaseUnits.length) {
      return toast.error(t("restaurantSetup.barPurchaseUnitsRequired"));
    }
    if (recipeDrafts.some((ingredient) => !ingredient.productId || !ingredient.quantity || !ingredient.unitCode)) {
      return toast.error(t("restaurantSetup.completeRecipeRows"));
    }
    if (promotionDrafts.some((promotion) => (
      !promotion.name.trim()
      || !promotion.value
      || !promotion.weekdays.length
      || !validTimeOfDay(promotion.startTime)
      || !validTimeOfDay(promotion.endTime)
      || minuteOfDay(promotion.startTime) >= minuteOfDay(promotion.endTime)
    ))) {
      return toast.error(t("restaurantSetup.completePromotionRows"));
    }
    if (variantDrafts.some((variant) => (
      !variant.name.trim()
      || !variant.price.trim()
      || !Number.isFinite(Number(variant.price))
      || Number(variant.price) < 0
      || variant.recipeIngredients.some((ingredient) => (
        !ingredient.productId || !ingredient.quantity || !ingredient.unitCode
        || !Number.isFinite(Number(ingredient.quantity)) || Number(ingredient.quantity) <= 0
      ))
    ))) {
      return toast.error(t("restaurantSetup.completeVariantRows", { defaultValue: "Complete each variant name, price, and recipe row." }));
    }
    if ((stockMode === "recipe" || barMeasureEnabled)
      && variantDrafts.some((variant) => variant.recipeIngredients.length === 0)) {
      return toast.error(t("restaurantSetup.variantRecipeRequired", { defaultValue: "Every stock-tracked variant needs its own recipe." }));
    }
    if (comboGroupDrafts.some((group) => (
      !group.name.trim()
      || !Number.isInteger(group.minSelections)
      || !Number.isInteger(group.maxSelections)
      || group.minSelections < 0
      || group.maxSelections < group.minSelections
      || group.maxSelections > group.options.length
      || group.options.length === 0
      || group.options.some((option) => !option.menuItemId || !Number.isInteger(Number(option.quantity)) || Number(option.quantity) < 1)
      || new Set(group.options.map((option) => option.menuItemId)).size !== group.options.length
    ))) {
      return toast.error(t("restaurantSetup.completeComboRows", { defaultValue: "Complete each combo group with unique component choices and valid selection limits." }));
    }
    const modifierGroups = selectedAssignments(setup?.modifierGroups || [], modifierSelection);
    if (comboGroupDrafts.length && (
      stockMode !== "none" || hasRecipe || barMeasureEnabled || modifierGroups.length
    )) {
      return toast.error(t("restaurantSetup.comboStockRestriction", { defaultValue: "Combo items cannot also use direct stock tracking, bar measures, or item modifiers." }));
    }
    const menuConfiguration = {
      menuCategoryId,
      menuName: menuName.trim() || null,
      menuDescription: menuDescription.trim() || null,
      prepTimeMinutes: prepTimeMinutes.trim() ? Number(prepTimeMinutes) : null,
      stockMode,
      restaurantPrice: restaurantPrice.trim() || null,
      restaurantTaxRateId: restaurantTaxRateId || null,
      classification: classification || null,
      barMeasure: barMeasureEnabled ? {
        enabled: true,
        stockProductId: barStockProductId,
        purchaseUnitCode: barPurchaseUnitCode,
        servingVolume: Number(barServingVolume),
        servingUnit: selectedBarProduct?.unit || "",
        measureName: barMeasureName.trim(),
      } : { enabled: false },
      recipeIngredients: recipeDrafts.map((ingredient) => ({
        productId: ingredient.productId,
        quantity: Number(ingredient.quantity),
        unitCode: ingredient.unitCode,
      })),
      variants: variantDrafts.map((variant) => ({
        name: variant.name.trim(),
        price: Number(variant.price),
        displayOrder: variant.displayOrder,
        isAvailable: variant.isAvailable,
        recipeIngredients: variant.recipeIngredients.map((ingredient) => ({
          productId: ingredient.productId,
          quantity: Number(ingredient.quantity),
          unitCode: ingredient.unitCode,
        })),
      })),
      comboGroups: comboGroupDrafts.map((group, displayOrder) => ({
        name: group.name.trim(),
        minSelections: group.minSelections,
        maxSelections: group.maxSelections,
        displayOrder,
        options: group.options.map((option, optionDisplayOrder) => ({
          menuItemId: option.menuItemId,
          quantity: Number(option.quantity),
          displayOrder: optionDisplayOrder,
        })),
      })),
      promotions: promotionDrafts.map((promotion) => ({
        ...(promotion.id ? { id: promotion.id } : {}),
        name: promotion.name.trim(),
        kind: promotion.kind,
        value: Number(promotion.value),
        weekdays: promotion.weekdays,
        startMinute: minuteOfDay(promotion.startTime),
        endMinute: minuteOfDay(promotion.endTime),
        isEnabled: promotion.isEnabled,
        startsAt: promotion.startsAt,
        endsAt: promotion.endsAt,
      })),
    };
    const operation = editingMenuItem
      ? () => updateRestaurantMenuItem(editingMenuItem.id, {
        stationId: stationId || "none",
        serviceChargeExempt,
        modifierGroups,
        ...menuConfiguration,
      }, accessToken, companyId)
      : () => createRestaurantMenuItem({
        productId,
        stationId: stationId || "none",
        serviceChargeExempt,
        modifierGroups,
        ...menuConfiguration,
      }, accessToken, companyId);
    const saved = await runSave(operation);
    if (saved) resetMenuItemForm();
  };

  const submitInventorySettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const saved = await runSave(() => updateRestaurantInventorySettings({
      recipeShortageMode: String(formData.get("recipeShortageMode")) as "warn" | "require_manager" | "block",
      unclassifiedItemMode: String(formData.get("unclassifiedItemMode")) as "warn" | "block",
      stationWarehouseOverrides: {
        kitchen: String(formData.get("kitchenWarehouse") || "") || null,
        bar: String(formData.get("barWarehouse") || "") || null,
      },
    }, accessToken, companyId));
    if (saved) await queryClient.invalidateQueries({ queryKey: ["restaurantSetup", companyId] });
  };

  const submitBulkClassification = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!bulkClassificationCategoryId) return;
    const saved = await runSave(
      () => bulkAssignRestaurantCategoryClassification({
        categoryId: bulkClassificationCategoryId,
        classification: bulkClassification,
      }, accessToken, companyId),
      t("restaurantSetup.categoryClassificationSaved"),
    );
    if (saved) setBulkClassificationCategoryId("");
  };

  const beginEditGroup = (group: RestaurantModifierGroup) => {
    setEditingGroup(group);
    setGroupName(group.name);
    setGroupSelectionMode(group.selectionMode);
    setGroupRequired(group.isRequired);
    setOptionDrafts(group.options.map((option) => ({
      id: option.id,
      name: option.name,
      priceDelta: String(option.priceDelta),
      sortOrder: option.sortOrder,
      isActive: option.isActive,
      stockEffects: (option.stockEffects || []).map((effect) => ({
        productId: effect.productId,
        effectType: effect.effectType,
        quantity: String(effect.quantity),
        unitCode: effect.unitCode,
      })),
    })));
  };

  const resetGroupForm = () => {
    setEditingGroup(null);
    setGroupName("");
    setGroupSelectionMode("single");
    setGroupRequired(false);
    setOptionDrafts([{ name: "", priceDelta: "0", sortOrder: 0, isActive: true, stockEffects: [] }]);
  };

  const submitModifierGroup = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const options = optionDrafts
      .filter((option) => option.name.trim())
      .map((option, index) => ({ ...option, name: option.name.trim(), sortOrder: index }));
    if (!options.length) return toast.error(t("restaurantSetup.addModifierChoice"));
    if (options.some((option) => option.stockEffects.some((effect) => (
      !effect.productId || !effect.quantity || !effect.unitCode
    )))) {
      return toast.error(t("restaurantSetup.completeModifierStockEffects"));
    }
    const activeOptionCount = options.filter((option) => option.isActive).length;
    if (!activeOptionCount) return toast.error(t("restaurantSetup.addModifierChoice"));
    const maxSelections = groupSelectionMode === "single" ? 1 : activeOptionCount;
    const operation = editingGroup
      ? () => updateRestaurantModifierGroup(editingGroup.id, {
        name: groupName.trim(),
        selectionMode: groupSelectionMode,
        isRequired: groupRequired,
        minSelections: groupRequired ? 1 : 0,
        maxSelections,
        isActive: editingGroup.isActive,
        options,
      }, accessToken, companyId)
      : () => createRestaurantModifierGroup({
        name: groupName.trim(),
        selectionMode: groupSelectionMode,
        isRequired: groupRequired,
        maxSelections,
        options,
      }, accessToken, companyId);
    const saved = await runSave(operation);
    if (saved) resetGroupForm();
  };

  const submitArea = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!areaName.trim()) return;
    const saved = await runSave(() => createRestaurantFloorArea({ name: areaName.trim() }, accessToken, companyId));
    if (saved) setAreaName("");
  };

  const submitTable = async (event: FormEvent<HTMLFormElement>, areaId: string) => {
    event.preventDefault();
    const draft = tableDraft[areaId] || { name: "", seats: "2" };
    const seats = Number(draft.seats);
    if (!draft.name.trim() || !Number.isInteger(seats) || seats < 1 || seats > 100) {
      return toast.error(t("restaurantSetup.tableValidation"));
    }
    const saved = await runSave(() => createRestaurantTable(areaId, {
      name: draft.name.trim(),
      seats,
    }, accessToken, companyId));
    if (saved) setTableDraft((current) => ({ ...current, [areaId]: { name: "", seats: "2" } }));
  };

  const updateCategoryStatus = (categoryId: string, isEnabled: boolean) => (
    runSave(() => updateRestaurantMenuCategory(categoryId, { isEnabled }, accessToken, companyId))
  );

  const submitMenuCategoryName = async (event: FormEvent<HTMLFormElement>, id: string) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const name = String(formData.get("name") || "").trim();
    if (!name) return;
    await runSave(() => updateRestaurantMenuCategory(id, { name }, accessToken, companyId));
  };

  const updateMenuStatus = (item: RestaurantMenuItem, changes: { isAvailable?: boolean }) => (
    runSave(() => updateRestaurantMenuItem(item.id, changes, accessToken, companyId))
  );

  const toggleRegisterFavorite = (item: RestaurantMenuItem) => {
    if (!favoriteRegisterId) return;
    const current = item.favoriteRegisterIds || [];
    const favoriteRegisterIds = current.includes(favoriteRegisterId)
      ? current.filter((id) => id !== favoriteRegisterId)
      : [...current, favoriteRegisterId];
    return runSave(() => updateRestaurantMenuItem(
      item.id,
      { favoriteRegisterIds },
      accessToken,
      companyId,
    ));
  };

  const updateGroupStatus = (group: RestaurantModifierGroup, isActive: boolean) => (
    runSave(() => updateRestaurantModifierGroup(group.id, {
      name: group.name,
      selectionMode: group.selectionMode,
      isRequired: group.isRequired,
      minSelections: group.minSelections,
      maxSelections: group.maxSelections,
      isActive,
      options: group.options.map((option) => ({
        id: option.id,
        name: option.name,
        priceDelta: option.priceDelta,
        sortOrder: option.sortOrder,
        isActive: option.isActive,
        stockEffects: option.stockEffects || [],
      })),
    }, accessToken, companyId))
  );

  const submitAreaEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingArea) return;
    const saved = await runSave(() => updateRestaurantFloorArea(editingArea.id, {
      name: editingArea.name.trim(),
    }, accessToken, companyId));
    if (saved) setEditingArea(null);
  };

  const submitTableEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingTable) return;
    const seats = Number(editingTable.seats);
    if (!editingTable.name.trim() || !Number.isInteger(seats) || seats < 1 || seats > 100) {
      return toast.error(t("restaurantSetup.tableValidation"));
    }
    const saved = await runSave(() => updateRestaurantTable(editingTable.id, {
      name: editingTable.name.trim(),
      seats,
    }, accessToken, companyId));
    if (saved) setEditingTable(null);
  };

  const sectionTitle = activeTab === "menu"
    ? t("restaurantSetup.menu")
    : activeTab === "stations"
      ? t("restaurantSetup.stations")
      : t("restaurantSetup.floor");

  if (restaurantConfiguration.isLoading && networkAvailable) {
    return (
      <Layout>
        <main className="flex min-h-48 items-center justify-center gap-3 p-6 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
          {t("restaurantSetup.loading")}
        </main>
      </Layout>
    );
  }

  if (restaurantConfiguration.isError && networkAvailable) {
    return (
      <Layout>
        <main className="mx-auto flex min-h-48 w-full max-w-3xl flex-col items-center justify-center gap-3 p-6 text-center">
          <p role="alert" className="text-sm text-destructive">{t("restaurantSetup.configurationLoadFailed")}</p>
          <button type="button" className={secondaryButtonClass} onClick={() => void restaurantConfiguration.refetch()}>
            {t("restaurantSetup.retry")}
          </button>
        </main>
      </Layout>
    );
  }

  if (!restaurantConfiguration.data && networkAvailable) return <Navigate to="/launcher" replace />;

  return (
    <Layout>
      <main className="restaurant-setup-page mx-auto box-border min-w-0 w-full max-w-[1600px] space-y-4 p-3 pb-20 text-foreground sm:space-y-6 sm:p-6" aria-labelledby="restaurant-setup-title">
        <header className="min-w-0 rounded-3xl border border-border bg-gradient-to-br from-card via-card to-primary/5 p-4 text-card-foreground shadow-sm sm:p-8">
          <div className="flex min-w-0 flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div className="min-w-0 max-w-3xl">
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-primary">
                <Settings2 className="h-4 w-4" />
                {t("restaurantSetup.workspace")}
              </div>
              <h1 id="restaurant-setup-title" className="text-2xl font-bold tracking-tight sm:text-3xl">
                {t("restaurantSetup.title")}
              </h1>
              <p className="mt-2 max-w-2xl break-words text-sm leading-6 text-muted-foreground sm:text-base">
                {t("restaurantSetup.subtitle")}
              </p>
            </div>
            <div className="grid min-w-0 grid-cols-1 gap-2 min-[400px]:grid-cols-3 sm:gap-3">
              {[
                { label: t("restaurantSetup.menuItems"), value: menuCount, icon: Utensils },
                { label: t("restaurantSetup.categories"), value: activeCategories.length, icon: CircleCheck },
                { label: t("restaurantSetup.tables"), value: tableCount, icon: Settings2 },
              ].map(({ label, value, icon: Icon }) => (
                <div key={label} className="min-w-0 rounded-2xl border border-border bg-muted/50 p-2.5 sm:min-w-[6.5rem] sm:p-3">
                  <Icon className="mb-2 h-4 w-4 text-primary" />
                  <div className="text-xl font-bold">{value}</div>
                  <div className="text-xs text-muted-foreground">{label}</div>
                </div>
              ))}
            </div>
          </div>
        </header>

        {!networkAvailable && (
          <aside role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-300/30 dark:bg-amber-300/10 dark:text-amber-100">
            {t("restaurantSetup.offlineReadOnly", {
              defaultValue: "Offline setup copy — changes are disabled until reconnection.",
            })}
            {offlineSetupSavedAt ? ` Last saved ${new Date(offlineSetupSavedAt).toLocaleString()}.` : ""}
          </aside>
        )}
        {offlineSetupCacheError && networkAvailable && (
          <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-300/30 dark:bg-amber-300/10 dark:text-amber-100">
            {offlineSetupCacheError}
          </p>
        )}

        <div className="flex justify-end">
          <Link to="/pos/restaurant/orders" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-semibold text-foreground hover:bg-muted">
            <ExternalLink className="h-4 w-4" />{t("restaurantSetup.openOrders")}
          </Link>
        </div>

        {setupQuery.isError && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
            <span>{setupQuery.error instanceof Error ? setupQuery.error.message : t("restaurantSetup.loadFailed")}</span>
            <button type="button" className={secondaryButtonClass} onClick={() => void setupQuery.refetch()}>
              {t("restaurantSetup.retry")}
            </button>
          </div>
        )}

        <div className="sticky top-0 z-30 -mx-3 flex flex-wrap items-center justify-between gap-4 bg-background/95 px-3 py-2 backdrop-blur sm:-mx-6 sm:px-6">
          <div role="tablist" aria-label={t("restaurantSetup.sections")} className="inline-flex flex-wrap gap-1 rounded-xl border border-border bg-card p-1">
            <SetupTabButton active={activeTab === "menu"} onClick={() => setActiveTab("menu")}>{t("restaurantSetup.menu")}</SetupTabButton>
            <SetupTabButton active={activeTab === "stations"} onClick={() => setActiveTab("stations")}>{t("restaurantSetup.stations")}</SetupTabButton>
            <SetupTabButton active={activeTab === "floor"} onClick={() => setActiveTab("floor")}>{t("restaurantSetup.floor")}</SetupTabButton>
          </div>
          <div className="text-sm font-semibold text-slate-500 dark:text-slate-400">{sectionTitle}</div>
        </div>

        {setupQuery.isLoading ? (
          <div className={`${cardClass} flex min-h-48 items-center justify-center gap-3 ${mutedClass}`}>
            <Loader2 className="h-5 w-5 animate-spin" />
            {t("restaurantSetup.loading")}
          </div>
        ) : setup ? (
          <>
            {activeTab === "menu" && (
              <div className="grid min-w-0 items-stretch gap-6 xl:h-[calc(100dvh-9rem)] xl:grid-cols-[minmax(0,1.25fr)_minmax(23rem,0.9fr)]">
                <div className="min-h-0 min-w-0 space-y-6 xl:overflow-y-auto xl:overscroll-contain xl:pr-2">
                  <section className={cardClass} aria-labelledby="restaurant-menu-categories-title">
                    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 id="restaurant-menu-categories-title" className="text-lg font-bold">{t("restaurantSetup.categories")}</h2>
                        <p className={mutedClass}>{t("restaurantSetup.categoriesDescription")}</p>
                      </div>
                      <form onSubmit={submitCategory} className="flex w-full gap-2 sm:w-auto">
                        <input
                          className={`${fieldClass} min-w-0 sm:w-56`}
                          value={menuCategoryName}
                          onChange={(event) => setMenuCategoryName(event.target.value)}
                          maxLength={120}
                          required
                          placeholder={t("restaurantSetup.enterMenuSectionName")}
                          aria-label={t("restaurantSetup.menuSectionName")}
                        />
                        <button className={primaryButtonClass} type="submit" disabled={mutation.isPending || !menuCategoryName.trim()}>
                          <Plus className="h-4 w-4" />
                          {t("restaurantSetup.add")}
                        </button>
                      </form>
                    </div>
                    {setup.categories.length ? (
                      <div className="grid gap-2">
                        {setup.categories.map((category) => (
                          <div key={category.id} className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2 dark:border-slate-700 dark:bg-slate-950">
                            <form
                              key={`${category.id}-${category.name}`}
                              onSubmit={(event) => void submitMenuCategoryName(event, category.id)}
                              className="flex min-w-0 flex-1 gap-2"
                            >
                              <input
                                className={`${fieldClass} min-w-0 flex-1`}
                                name="name"
                                defaultValue={category.name}
                                maxLength={120}
                                required
                                aria-label={t("restaurantSetup.menuSectionName")}
                              />
                              <button type="submit" className={secondaryButtonClass} disabled={mutation.isPending}>
                                {t("restaurantSetup.saveMenuSection")}
                              </button>
                            </form>
                            <button
                              type="button"
                              className={`${secondaryButtonClass} whitespace-nowrap`}
                              onClick={() => void updateCategoryStatus(category.id, !category.isEnabled)}
                              disabled={mutation.isPending}
                            >
                              {category.isEnabled ? t("restaurantSetup.removeFromMenu") : t("restaurantSetup.addToMenu")}
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-600 dark:bg-slate-950 dark:text-slate-400">{t("restaurantSetup.noCategories")}</p>
                    )}
                    <form onSubmit={submitBulkClassification} className="mt-4 grid gap-2 rounded-xl border border-border bg-muted/30 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(9rem,0.7fr)_auto]">
                      <label className="grid gap-1.5 text-sm font-medium">
                        {t("restaurantSetup.bulkClassificationCategory")}
                        <select
                          className={fieldClass}
                          value={bulkClassificationCategoryId}
                          onChange={(event) => setBulkClassificationCategoryId(event.target.value)}
                          required
                        >
                          <option value="">{t("restaurantSetup.chooseProductCategory")}</option>
                          {activeProductCategories.map((category) => (
                            <option key={category.id} value={category.id}>{category.name}</option>
                          ))}
                        </select>
                      </label>
                      <label className="grid gap-1.5 text-sm font-medium">
                        {t("restaurantSetup.classification")}
                        <select className={fieldClass} value={bulkClassification} onChange={(event) => setBulkClassification(event.target.value as "goods" | "service")}>
                          <option value="goods">{t("restaurantSetup.goods")}</option>
                          <option value="service">{t("restaurantSetup.service")}</option>
                        </select>
                      </label>
                      <div className="flex items-end">
                        <button className={`${secondaryButtonClass} w-full`} type="submit" disabled={mutation.isPending || !bulkClassificationCategoryId}>
                          {t("restaurantSetup.assignCategory")}
                        </button>
                      </div>
                    </form>
                  </section>

                  <section className={cardClass} aria-labelledby="restaurant-courses-title">
                    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h2 id="restaurant-courses-title" className="text-lg font-bold">{t("restaurantSetup.courses", { defaultValue: "Courses" })}</h2>
                        <p className={mutedClass}>{t("restaurantSetup.coursesHelp", { defaultValue: "Configure the named courses staff can hold and fire during service." })}</p>
                      </div>
                      <form onSubmit={submitCourse} className="flex w-full gap-2 sm:w-auto">
                        <input className={`${fieldClass} min-w-0 sm:w-56`} value={courseName} onChange={(event) => setCourseName(event.target.value)} maxLength={80} required placeholder={t("restaurantSetup.courseName", { defaultValue: "Course name" })} />
                        <button className={primaryButtonClass} type="submit" disabled={mutation.isPending || !courseName.trim()}>
                          <Plus className="h-4 w-4" />{t("restaurantSetup.add")}
                        </button>
                      </form>
                    </div>
                    {setup.courses.length ? (
                      <div className="grid gap-2">
                        {setup.courses.map((course) => (
                          <div key={course.id} className="flex flex-wrap items-center gap-2 rounded-xl border bg-muted/30 p-2">
                            <form onSubmit={(event) => void updateCourse(event, course.id)} className="flex min-w-0 flex-1 gap-2">
                              <input className={`${fieldClass} min-w-0 flex-1`} name="name" defaultValue={course.name} maxLength={80} required aria-label={t("restaurantSetup.courseName", { defaultValue: "Course name" })} />
                              <button type="submit" className={secondaryButtonClass} disabled={mutation.isPending}>{t("restaurantSetup.saveChanges")}</button>
                            </form>
                            <button
                              type="button"
                              className={secondaryButtonClass}
                              disabled={mutation.isPending}
                              onClick={() => void runSave(() => updateRestaurantCourse(course.id, { isActive: !course.isActive }, accessToken, companyId))}
                            >
                              {course.isActive ? t("restaurantSetup.deactivateCourse", { defaultValue: "Deactivate" }) : t("restaurantSetup.activateCourse", { defaultValue: "Activate" })}
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="rounded-lg bg-muted/40 p-4 text-sm text-muted-foreground">{t("restaurantSetup.noCourses", { defaultValue: "Add courses such as Starters, Mains, and Desserts." })}</p>
                    )}
                  </section>

                  <section className={cardClass} aria-labelledby="restaurant-stock-settings-title">
                    <h2 id="restaurant-stock-settings-title" className="text-lg font-bold">{t("restaurantSetup.inventorySettings")}</h2>
                    <p className={`mt-1 ${mutedClass}`}>{t("restaurantSetup.inventorySettingsHelp")}</p>
                    <form
                      key={`${setup.inventorySettings.recipeShortageMode}-${setup.inventorySettings.unclassifiedItemMode}-${setup.inventorySettings.stationWarehouseOverrides.kitchen || ""}-${setup.inventorySettings.stationWarehouseOverrides.bar || ""}`}
                      onSubmit={submitInventorySettings}
                      className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
                    >
                      <label className="grid gap-1.5 text-sm font-medium">
                        {t("restaurantSetup.shortageMode")}
                        <select className={fieldClass} name="recipeShortageMode" defaultValue={setup.inventorySettings.recipeShortageMode}>
                          <option value="warn">{t("restaurantSetup.shortageWarn")}</option>
                          <option value="require_manager">{t("restaurantSetup.shortageManager")}</option>
                          <option value="block">{t("restaurantSetup.shortageBlock")}</option>
                        </select>
                      </label>
                      <label className="grid gap-1.5 text-sm font-medium">
                        {t("restaurantSetup.unclassifiedItemMode")}
                        <select className={fieldClass} name="unclassifiedItemMode" defaultValue={setup.inventorySettings.unclassifiedItemMode}>
                          <option value="warn">{t("restaurantSetup.unclassifiedWarn")}</option>
                          <option value="block">{t("restaurantSetup.unclassifiedBlock")}</option>
                        </select>
                      </label>
                      {(["kitchen", "bar", "grill"] as const).map((station) => (
                        <label key={station} className="grid gap-1.5 text-sm font-medium">
                          {station === "kitchen"
                            ? t("restaurantSetup.kitchenWarehouse")
                            : station === "bar"
                              ? t("restaurantSetup.barWarehouse")
                              : t("restaurantSetup.grillWarehouse", { defaultValue: "Grill stock warehouse" })}
                          <select
                            className={fieldClass}
                            name={`${station}Warehouse`}
                            defaultValue={setup.inventorySettings.stationWarehouseOverrides[station] || ""}
                          >
                            <option value="">{t("restaurantSetup.useRegisterWarehouse")}</option>
                            {setup.warehouses.map((warehouse) => (
                              <option key={warehouse.id} value={warehouse.id}>{warehouse.name} · {warehouse.code}</option>
                            ))}
                          </select>
                        </label>
                      ))}
                      <div className="flex items-end sm:col-span-2 lg:col-span-1">
                        <button className={`${primaryButtonClass} w-full`} type="submit" disabled={mutation.isPending}>
                          {mutation.isPending && <Loader2 className="size-4 animate-spin" />}
                          {t("restaurantSetup.saveInventorySettings")}
                        </button>
                      </div>
                    </form>
                  </section>

                  {(setup.taxOverrideIssues.length > 0 || setup.refusedTaxOverrideIssues.length > 0) && (
                    <section className={cardClass} aria-labelledby="restaurant-tax-override-issues">
                      <h2 id="restaurant-tax-override-issues" className="text-lg font-bold">{t("restaurantSetup.taxOverrideIssues")}</h2>
                      <p className={`mt-1 ${mutedClass}`}>{t("restaurantSetup.taxOverrideIssuesHelp")}</p>
                      <ul className="mt-3 space-y-2">
                        {setup.taxOverrideIssues.map((item) => (
                          <li key={item.id} className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
                            <strong>{item.menuName || item.product.name}</strong>
                            <span className="ml-2">{t(item.taxOverrideStatus === "mismatch" ? "restaurantSetup.taxOverrideMismatch" : "restaurantSetup.taxOverrideUnavailable")}</span>
                            {item.taxOverrideStatus === "mismatch" && <p className="mt-1 text-xs">{t("restaurantSetup.ebmTaxMustMatch")}</p>}
                          </li>
                        ))}
                        {setup.refusedTaxOverrideIssues.map((issue) => (
                          <li key={issue.id} className="rounded-lg border border-rose-300 bg-rose-50 p-3 text-sm text-rose-950 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-100">
                            <strong>{issue.productName}</strong>
                            <span className="ml-2">{t("restaurantSetup.taxOverrideRefused", {
                              requestedTax: `${issue.requestedTaxCode} · ${issue.requestedTaxRate}%`,
                              productTax: issue.productTaxCode == null
                                ? t("restaurantSetup.noProductTax")
                                : `${issue.productTaxCode} · ${issue.productTaxRate}%`,
                            })}</span>
                            <time className="mt-1 block text-xs" dateTime={issue.createdAt}>
                              {new Date(issue.createdAt).toLocaleString()}
                            </time>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {setup.unclassifiedItems.length > 0 && (
                    <section className={cardClass} aria-labelledby="restaurant-unclassified-items">
                      <h2 id="restaurant-unclassified-items" className="text-lg font-bold">{t("restaurantSetup.unclassifiedItems")}</h2>
                      <p className={`mt-1 ${mutedClass}`}>{t("restaurantSetup.unclassifiedItemsHelp")}</p>
                      <ul className="mt-3 flex flex-wrap gap-2">
                        {setup.unclassifiedItems.map((item) => (
                          <li key={item.id} className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1.5 text-sm text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
                            {item.menuName || item.product.name}
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}

                  <section className={cardClass} aria-labelledby="restaurant-menu-items-title">
                    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                      <div>
                        <h2 id="restaurant-menu-items-title" className="text-lg font-bold">{t("restaurantSetup.menuItems")}</h2>
                        <p className={mutedClass}>{t("restaurantSetup.menuItemsDescription")}</p>
                      </div>
                      {restaurantRegisters.length > 0 && (
                        <label className="grid gap-1 text-xs font-semibold">
                          {t("restaurantSetup.favoriteRegister", { defaultValue: "Bar favorites for register" })}
                          <select
                            className={fieldClass}
                            value={favoriteRegisterId}
                            onChange={(event) => setFavoriteRegisterId(event.target.value)}
                          >
                            {restaurantRegisters.map((register) => (
                              <option key={register.id} value={register.id}>{register.name}</option>
                            ))}
                          </select>
                        </label>
                      )}
                      <form
                        onSubmit={(event) => {
                          event.preventDefault();
                          setProductSearch(productSearchInput.trim());
                        }}
                        className="flex w-full gap-2 sm:w-auto"
                      >
                        <label className="relative min-w-0 flex-1 sm:w-64">
                          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                          <input
                            className={`${fieldClass} pl-9`}
                            value={productSearchInput}
                            onChange={(event) => setProductSearchInput(event.target.value)}
                            maxLength={100}
                            placeholder={t("restaurantSetup.searchProducts")}
                            aria-label={t("restaurantSetup.searchProducts")}
                          />
                        </label>
                        <button type="submit" className={secondaryButtonClass}>{t("restaurantSetup.search")}</button>
                      </form>
                    </div>

                    <form onSubmit={submitMenuItem} className="mb-6 grid gap-4 rounded-xl border border-cyan-200 bg-cyan-50/60 p-4 dark:border-cyan-900 dark:bg-cyan-950/20">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h3 className="font-semibold">{editingMenuItem ? t("restaurantSetup.editMenuItem") : t("restaurantSetup.addProduct")}</h3>
                          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{t("restaurantSetup.sharedProductNote")}</p>
                        </div>
                        {editingMenuItem && (
                          <button type="button" className={secondaryButtonClass} onClick={resetMenuItemForm}>
                            <X className="h-4 w-4" /> {t("restaurantSetup.cancel")}
                          </button>
                        )}
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {!editingMenuItem && (
                          <label className="grid gap-1.5 text-sm font-medium">
                            {t("restaurantSetup.product")}
                            <select className={fieldClass} value={productId} onChange={(event) => setProductId(event.target.value)} required>
                              <option value="">{t("restaurantSetup.chooseProduct")}</option>
                              {eligibleProducts.filter((product) => !setup.menuItems.some((item) => item.productId === product.id)).map((product) => (
                                  <option key={product.id} value={product.id}>{product.name} · {product.categoryName || product.sku}</option>
                              ))}
                            </select>
                          </label>
                        )}
                        <label className="grid gap-1.5 text-sm font-medium">
                          {t("restaurantSetup.menuSectionName")}
                          <select
                            className={fieldClass}
                            value={menuCategoryId}
                            onChange={(event) => setMenuCategoryId(event.target.value)}
                            required
                          >
                            <option value="">{t("restaurantSetup.chooseMenuSection")}</option>
                            {setup.categories
                              .filter((category) => category.isEnabled || category.id === editingMenuItem?.menuCategoryId)
                              .map((category) => (
                                <option key={category.id} value={category.id}>{category.name}</option>
                              ))}
                          </select>
                        </label>
                        <label className="grid gap-1.5 text-sm font-medium">
                          {t("restaurantSetup.preparationStation")}
                          <select className={fieldClass} value={stationId} onChange={(event) => setStationId(event.target.value)}>
                              <option value="none">{t("restaurantSetup.noPreparation")}</option>
                              {activeStations.map((station) => <option key={station.id} value={station.id}>{station.name}</option>)}
                          </select>
                        </label>
                      </div>
                      <label className="grid max-w-xs gap-1.5 text-sm font-medium">
                        {t("restaurantSetup.prepTimeTarget")}
                        <input
                          className={fieldClass}
                          type="number"
                          min={1}
                          max={240}
                          step={1}
                          value={prepTimeMinutes}
                          onChange={(event) => setPrepTimeMinutes(event.target.value)}
                          placeholder={t("restaurantSetup.prepTimeTargetPlaceholder")}
                        />
                        <span className="text-xs font-normal text-muted-foreground">{t("restaurantSetup.prepTimeTargetHelp")}</span>
                      </label>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="grid gap-1.5 text-sm font-medium">
                          {t("restaurantSetup.menuDisplayName")}
                          <input
                            className={fieldClass}
                            value={menuName}
                            onChange={(event) => setMenuName(event.target.value)}
                            maxLength={180}
                            placeholder={t("restaurantSetup.menuDisplayNamePlaceholder")}
                          />
                          <span className="text-xs font-normal text-muted-foreground">{t("restaurantSetup.menuDisplayNameHelp")}</span>
                        </label>
                        <label className="grid gap-1.5 text-sm font-medium sm:col-span-2">
                          {t("restaurantSetup.menuDescription")}
                          <textarea
                            className={fieldClass}
                            value={menuDescription}
                            onChange={(event) => setMenuDescription(event.target.value)}
                            maxLength={1000}
                            rows={3}
                            placeholder={t("restaurantSetup.menuDescriptionPlaceholder")}
                          />
                        </label>
                      </div>
                      <label className="flex items-start gap-3 rounded-lg border border-slate-200 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-900">
                        <input
                          type="checkbox"
                          checked={serviceChargeExempt}
                          onChange={(event) => setServiceChargeExempt(event.target.checked)}
                          className="mt-1 accent-cyan-700"
                        />
                        <span>
                          <span className="block font-medium">{t("restaurantSetup.serviceChargeExempt")}</span>
                          <span className="block text-xs text-slate-500">{t("restaurantSetup.serviceChargeExemptHelp")}</span>
                        </span>
                      </label>
                      {displayedProduct && (
                        <div className="grid gap-3 rounded-lg border border-slate-200 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-900 sm:grid-cols-2">
                          <div><span className="text-slate-500">{t("restaurantSetup.category")}:</span> <strong>{displayedProduct.categoryName}</strong></div>
                          <div><span className="text-slate-500">{t("restaurantSetup.productPrice")}:</span> <strong>{priceText(displayedProduct.sellingPrice, formatCurrency)}</strong></div>
                          <label className="grid gap-1.5 font-medium">
                            {t("restaurantSetup.restaurantPrice")}
                            <input
                              className={fieldClass}
                              type="number"
                              min="0"
                              step="0.0001"
                              value={restaurantPrice}
                              onChange={(event) => setRestaurantPrice(event.target.value)}
                              placeholder={String(displayedProduct.sellingPrice)}
                            />
                            <span className="text-xs font-normal text-slate-500">
                              {restaurantPrice.trim() ? t("restaurantSetup.restaurantPriceOverride") : t("restaurantSetup.usingProductPrice")}
                            </span>
                          </label>
                          <label className="grid gap-1.5 font-medium">
                            {t("restaurantSetup.restaurantTaxClass")}
                            <select className={fieldClass} value={restaurantTaxRateId} onChange={(event) => setRestaurantTaxRateId(event.target.value)}>
                              <option value="">{t("restaurantSetup.useProductTax")}</option>
                              {setup.taxClasses.map((taxClass) => (
                                <option key={taxClass.id} value={taxClass.id}>{taxClass.name} · {taxClass.code} · {taxClass.ratePct}%</option>
                              ))}
                            </select>
                            <span className="text-xs font-normal text-slate-500">
                              {t("restaurantSetup.productTax")}: {displayedProduct.taxCode} · {String(displayedProduct.taxRate)}%
                            </span>
                          </label>
                          <label className="grid gap-1.5 font-medium">
                            {t("restaurantSetup.classification")}
                            <select className={fieldClass} value={classification} onChange={(event) => setClassification(event.target.value as "" | "goods" | "service")}>
                              <option value="">{t("restaurantSetup.unclassified")}</option>
                              <option value="goods">{t("restaurantSetup.goods")}</option>
                              <option value="service">{t("restaurantSetup.service")}</option>
                            </select>
                          </label>
                          {setup.taxOverrideIssues.some((item) => item.id === editingMenuItem?.id) && (
                            <p className="text-xs text-amber-700 dark:text-amber-300 sm:col-span-2">
                              {t("restaurantSetup.ebmTaxMustMatch")}
                            </p>
                          )}
                        </div>
                      )}
                      <section className="grid gap-3 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900" aria-label={t("restaurantSetup.stockHandling")}>
                        <div>
                          <h4 className="font-semibold">{t("restaurantSetup.stockHandling")}</h4>
                          <p className="mt-1 text-xs text-slate-500">{t("restaurantSetup.stockHandlingHelp")}</p>
                        </div>
                        <label className="grid gap-1.5 text-sm font-medium sm:max-w-sm">
                          {t("restaurantSetup.stockMode")}
                          <select className={fieldClass} value={stockMode} onChange={(event) => setStockMode(event.target.value as "none" | "recipe" | "goods")}>
                            <option value="none">{t("restaurantSetup.noDirectStock")}</option>
                            <option value="recipe">{t("restaurantSetup.recipeStock")}</option>
                            <option value="goods">{t("restaurantSetup.packagedGoods")}</option>
                          </select>
                        </label>
                        {stockMode === "recipe" && (
                          <div className="grid gap-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <h5 className="font-semibold">{t("restaurantSetup.recipeIngredients")}</h5>
                                <p className="text-xs text-slate-500">{t("restaurantSetup.recipeIngredientsHelp")}</p>
                              </div>
                              <button type="button" className={secondaryButtonClass} onClick={() => setRecipeDrafts((rows) => [...rows, { productId: "", quantity: "", unitCode: "base" }])}>
                                <Plus className="size-4" /> {t("restaurantSetup.addIngredient")}
                              </button>
                            </div>
                            {recipeDrafts.map((ingredient, index) => {
                              const ingredientProduct = stockProducts.find((product) => product.id === ingredient.productId);
                              return (
                                <div key={index} className="grid items-end gap-2 rounded-lg bg-slate-50 p-3 dark:bg-slate-950/50 sm:grid-cols-[minmax(0,1.4fr)_minmax(7rem,0.7fr)_minmax(8rem,0.8fr)_auto]">
                                  <label className="grid gap-1 text-xs font-semibold">
                                    {t("restaurantSetup.stockItem")}
                                    <select
                                      className={fieldClass}
                                      value={ingredient.productId}
                                      required
                                      onChange={(event) => setRecipeDrafts((rows) => rows.map((row, rowIndex) => rowIndex === index
                                        ? { ...row, productId: event.target.value, unitCode: "base" }
                                        : row))}
                                    >
                                      <option value="">{t("restaurantSetup.chooseStockItem")}</option>
                                      {stockProducts.filter((product) => product.id !== displayedProduct?.id).map((product) => (
                                        <option key={product.id} value={product.id}>{product.name} · {product.sku}</option>
                                      ))}
                                    </select>
                                  </label>
                                  <label className="grid gap-1 text-xs font-semibold">
                                    {t("restaurantSetup.quantityPerServing")}
                                    <input
                                      className={fieldClass}
                                      type="number"
                                      min="0.0001"
                                      step="0.0001"
                                      value={ingredient.quantity}
                                      required
                                      onChange={(event) => setRecipeDrafts((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, quantity: event.target.value } : row))}
                                    />
                                  </label>
                                  <label className="grid gap-1 text-xs font-semibold">
                                    {t("restaurantSetup.unit")}
                                    <select
                                      className={fieldClass}
                                      value={ingredient.unitCode}
                                      required
                                      disabled={!ingredientProduct}
                                      onChange={(event) => setRecipeDrafts((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, unitCode: event.target.value } : row))}
                                    >
                                      <option value="base">{ingredientProduct?.unit || t("restaurantSetup.baseUnit")}</option>
                                      {ingredientProduct?.purchaseUnits.map((unit) => (
                                        <option key={unit.code} value={unit.code}>{unit.label} · {unit.baseQuantity} {ingredientProduct.unit}</option>
                                      ))}
                                    </select>
                                  </label>
                                  <button type="button" className={`${secondaryButtonClass} text-destructive`} aria-label={t("restaurantSetup.removeIngredient")} onClick={() => setRecipeDrafts((rows) => rows.filter((_, rowIndex) => rowIndex !== index))}>
                                    <X className="size-4" />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                        <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700">
                          <input type="checkbox" checked={barMeasureEnabled} onChange={(event) => setBarMeasureEnabled(event.target.checked)} className="mt-1 accent-cyan-700" />
                          <span>
                            <span className="block font-medium">{t("restaurantSetup.enableBarMeasure")}</span>
                            <span className="block text-xs text-slate-500">{t("restaurantSetup.enableBarMeasureHelp")}</span>
                          </span>
                        </label>
                        {barMeasureEnabled && (
                          <div className="grid gap-3 rounded-lg border border-slate-200 p-3 dark:border-slate-700 sm:grid-cols-2 lg:grid-cols-4">
                            <label className="grid gap-1.5 text-sm font-medium">
                              {t("restaurantSetup.barStockProduct")}
                              <select
                                className={fieldClass}
                                value={barStockProductId}
                                required
                                onChange={(event) => {
                                  const nextProduct = stockProducts.find((product) => product.id === event.target.value);
                                  setBarStockProductId(event.target.value);
                                  setBarPurchaseUnitCode(nextProduct?.purchaseUnits[0]?.code || "");
                                }}
                              >
                                <option value="">{t("restaurantSetup.chooseStockItem")}</option>
                                {stockProducts.map((product) => <option key={product.id} value={product.id}>{product.name} · {product.unit}</option>)}
                              </select>
                            </label>
                            <label className="grid gap-1.5 text-sm font-medium">
                              {t("restaurantSetup.bottlePurchaseUnit")}
                              <select
                                className={fieldClass}
                                value={barPurchaseUnitCode}
                                required
                                disabled={!selectedBarProduct?.purchaseUnits.length}
                                onChange={(event) => setBarPurchaseUnitCode(event.target.value)}
                              >
                                <option value="">{t("restaurantSetup.chooseBottleUnit")}</option>
                                {selectedBarProduct?.purchaseUnits.map((unit) => (
                                  <option key={unit.code} value={unit.code}>{unit.label} · {unit.baseQuantity} {selectedBarProduct.unit}</option>
                                ))}
                              </select>
                            </label>
                            <label className="grid gap-1.5 text-sm font-medium">
                              {t("restaurantSetup.servingVolume")}
                              <div className="flex gap-2">
                                <input className={fieldClass} type="number" min="0.0001" step="0.0001" value={barServingVolume} required onChange={(event) => setBarServingVolume(event.target.value)} />
                                <span className="flex h-10 min-w-12 items-center justify-center rounded-lg border border-input bg-muted px-2 text-sm">{selectedBarProduct?.unit || "—"}</span>
                              </div>
                            </label>
                            <label className="grid gap-1.5 text-sm font-medium">
                              {t("restaurantSetup.measureName")}
                              <input className={fieldClass} value={barMeasureName} maxLength={32} required onChange={(event) => setBarMeasureName(event.target.value)} />
                            </label>
                            {selectedBarProduct && barPurchaseUnitCode && Number(barServingVolume) > 0 && (
                              <p className="text-xs text-slate-600 dark:text-slate-400 sm:col-span-2 lg:col-span-4">
                                {t("restaurantSetup.poursPerBottle")}: {(
                                  (selectedBarProduct.purchaseUnits.find((unit) => unit.code === barPurchaseUnitCode)?.baseQuantity || 0)
                                  / Number(barServingVolume)
                                ).toFixed(2)}
                              </p>
                            )}
                          </div>
                        )}
                      </section>
                      <section className="grid gap-3 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900" aria-label={t("restaurantSetup.variants", { defaultValue: "Size variants" })}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h4 className="font-semibold">{t("restaurantSetup.variants", { defaultValue: "Size variants" })}</h4>
                            <p className="mt-1 text-xs text-slate-500">{t("restaurantSetup.variantsHelp", { defaultValue: "Set an explicit menu price and, when tracking stock, a recipe for each size." })}</p>
                          </div>
                          <button
                            type="button"
                            className={secondaryButtonClass}
                            disabled={variantDrafts.length >= 30}
                            onClick={() => setVariantDrafts((rows) => [...rows, {
                              name: "",
                              price: "",
                              displayOrder: rows.length,
                              isAvailable: true,
                              recipeIngredients: [],
                            }])}
                          >
                            <Plus className="size-4" /> {t("restaurantSetup.addVariant", { defaultValue: "Add size" })}
                          </button>
                        </div>
                        {variantDrafts.map((variant, variantIndex) => (
                          <article key={variantIndex} className="grid gap-3 rounded-lg bg-slate-50 p-3 dark:bg-slate-950/50">
                            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(8rem,0.6fr)_auto_auto]">
                              <label className="grid gap-1 text-xs font-semibold">
                                {t("restaurantSetup.variantName", { defaultValue: "Size name" })}
                                <input className={fieldClass} value={variant.name} maxLength={120} required onChange={(event) => setVariantDrafts((rows) => rows.map((row, index) => index === variantIndex ? { ...row, name: event.target.value } : row))} />
                              </label>
                              <label className="grid gap-1 text-xs font-semibold">
                                {t("restaurantSetup.variantPrice", { defaultValue: "Price" })}
                                <input className={fieldClass} type="number" min="0" step="0.01" value={variant.price} required onChange={(event) => setVariantDrafts((rows) => rows.map((row, index) => index === variantIndex ? { ...row, price: event.target.value } : row))} />
                              </label>
                              <label className="inline-flex items-center gap-2 text-xs font-semibold">
                                <input type="checkbox" checked={variant.isAvailable} onChange={(event) => setVariantDrafts((rows) => rows.map((row, index) => index === variantIndex ? { ...row, isAvailable: event.target.checked } : row))} />
                                {t("restaurantSetup.available")}
                              </label>
                              <button type="button" className={`${secondaryButtonClass} text-destructive`} onClick={() => setVariantDrafts((rows) => rows.filter((_, index) => index !== variantIndex))}>
                                <X className="size-4" /> {t("restaurantSetup.removeVariant", { defaultValue: "Remove size" })}
                              </button>
                            </div>
                            <div className="grid gap-2">
                              <div className="flex items-center justify-between gap-2">
                                <h5 className="text-sm font-semibold">{t("restaurantSetup.variantRecipe", { defaultValue: "Size recipe" })}</h5>
                                <button type="button" className={secondaryButtonClass} onClick={() => setVariantDrafts((rows) => rows.map((row, index) => index === variantIndex ? {
                                  ...row,
                                  recipeIngredients: [...row.recipeIngredients, { productId: "", quantity: "", unitCode: "base" }],
                                } : row))}>
                                  <Plus className="size-4" /> {t("restaurantSetup.addIngredient")}
                                </button>
                              </div>
                              {variant.recipeIngredients.map((ingredient, ingredientIndex) => {
                                const ingredientProduct = stockProducts.find((product) => product.id === ingredient.productId);
                                return (
                                  <div key={ingredientIndex} className="grid items-end gap-2 sm:grid-cols-[minmax(0,1.4fr)_minmax(7rem,0.7fr)_minmax(8rem,0.8fr)_auto]">
                                    <label className="grid gap-1 text-xs font-semibold">
                                      {t("restaurantSetup.stockItem")}
                                      <select className={fieldClass} value={ingredient.productId} onChange={(event) => setVariantDrafts((rows) => rows.map((row, index) => index === variantIndex ? {
                                        ...row,
                                        recipeIngredients: row.recipeIngredients.map((entry, entryIndex) => entryIndex === ingredientIndex
                                          ? { ...entry, productId: event.target.value, unitCode: "base" }
                                          : entry),
                                      } : row))}>
                                        <option value="">{t("restaurantSetup.chooseStockItem")}</option>
                                        {stockProducts.filter((product) => product.id !== displayedProduct?.id).map((product) => <option key={product.id} value={product.id}>{product.name} · {product.sku}</option>)}
                                      </select>
                                    </label>
                                    <label className="grid gap-1 text-xs font-semibold">
                                      {t("restaurantSetup.quantityPerServing")}
                                      <input className={fieldClass} type="number" min="0.0001" step="0.0001" value={ingredient.quantity} onChange={(event) => setVariantDrafts((rows) => rows.map((row, index) => index === variantIndex ? {
                                        ...row,
                                        recipeIngredients: row.recipeIngredients.map((entry, entryIndex) => entryIndex === ingredientIndex ? { ...entry, quantity: event.target.value } : entry),
                                      } : row))} />
                                    </label>
                                    <label className="grid gap-1 text-xs font-semibold">
                                      {t("restaurantSetup.unit")}
                                      <select className={fieldClass} value={ingredient.unitCode} disabled={!ingredientProduct} onChange={(event) => setVariantDrafts((rows) => rows.map((row, index) => index === variantIndex ? {
                                        ...row,
                                        recipeIngredients: row.recipeIngredients.map((entry, entryIndex) => entryIndex === ingredientIndex ? { ...entry, unitCode: event.target.value } : entry),
                                      } : row))}>
                                        <option value="base">{ingredientProduct?.unit || t("restaurantSetup.baseUnit")}</option>
                                        {ingredientProduct?.purchaseUnits.map((unit) => <option key={unit.code} value={unit.code}>{unit.label} · {unit.baseQuantity} {ingredientProduct.unit}</option>)}
                                      </select>
                                    </label>
                                    <button type="button" className={`${secondaryButtonClass} text-destructive`} aria-label={t("restaurantSetup.removeIngredient")} onClick={() => setVariantDrafts((rows) => rows.map((row, index) => index === variantIndex ? {
                                      ...row,
                                      recipeIngredients: row.recipeIngredients.filter((_, entryIndex) => entryIndex !== ingredientIndex),
                                    } : row))}>
                                      <X className="size-4" />
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </article>
                        ))}
                      </section>
                      <section className="grid gap-3 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900" aria-label={t("restaurantSetup.combos", { defaultValue: "Combo choices" })}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h4 className="font-semibold">{t("restaurantSetup.combos", { defaultValue: "Combo choices" })}</h4>
                            <p className="mt-1 text-xs text-slate-500">{t("restaurantSetup.combosHelp", { defaultValue: "Select component menu items; stock and kitchen routing follow each chosen component." })}</p>
                          </div>
                          <button
                            type="button"
                            className={secondaryButtonClass}
                            disabled={comboGroupDrafts.length >= 20}
                            onClick={() => setComboGroupDrafts((rows) => [...rows, {
                              name: "",
                              minSelections: 1,
                              maxSelections: 1,
                              options: [{ menuItemId: "", quantity: "1" }],
                            }])}
                          >
                            <Plus className="size-4" /> {t("restaurantSetup.addComboGroup", { defaultValue: "Add choice group" })}
                          </button>
                        </div>
                        {comboGroupDrafts.length > 0 && <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-100">{t("restaurantSetup.comboStockRestriction", { defaultValue: "Combo items cannot also use direct stock tracking, bar measures, or item modifiers." })}</p>}
                        {comboGroupDrafts.map((group, groupIndex) => (
                          <article key={groupIndex} className="grid gap-3 rounded-lg bg-slate-50 p-3 dark:bg-slate-950/50">
                            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_7rem_7rem_auto]">
                              <label className="grid gap-1 text-xs font-semibold">
                                {t("restaurantSetup.comboGroupName", { defaultValue: "Choice group" })}
                                <input className={fieldClass} value={group.name} maxLength={120} onChange={(event) => setComboGroupDrafts((rows) => rows.map((row, index) => index === groupIndex ? { ...row, name: event.target.value } : row))} />
                              </label>
                              <label className="grid gap-1 text-xs font-semibold">
                                {t("restaurantSetup.minimumChoices", { defaultValue: "Minimum" })}
                                <input className={fieldClass} type="number" min="0" max={group.options.length} value={group.minSelections} onChange={(event) => setComboGroupDrafts((rows) => rows.map((row, index) => index === groupIndex ? { ...row, minSelections: Number(event.target.value) || 0 } : row))} />
                              </label>
                              <label className="grid gap-1 text-xs font-semibold">
                                {t("restaurantSetup.maximumChoices", { defaultValue: "Maximum" })}
                                <input className={fieldClass} type="number" min="0" max={group.options.length} value={group.maxSelections} onChange={(event) => setComboGroupDrafts((rows) => rows.map((row, index) => index === groupIndex ? { ...row, maxSelections: Number(event.target.value) || 0 } : row))} />
                              </label>
                              <button type="button" className={`${secondaryButtonClass} text-destructive`} onClick={() => setComboGroupDrafts((rows) => rows.filter((_, index) => index !== groupIndex))}>
                                <X className="size-4" /> {t("restaurantSetup.removeComboGroup", { defaultValue: "Remove group" })}
                              </button>
                            </div>
                            {group.options.map((option, optionIndex) => (
                              <div key={optionIndex} className="grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_8rem_auto]">
                                <label className="grid gap-1 text-xs font-semibold">
                                  {t("restaurantSetup.comboComponent", { defaultValue: "Component menu item" })}
                                  <select className={fieldClass} value={option.menuItemId} onChange={(event) => setComboGroupDrafts((rows) => rows.map((row, index) => index === groupIndex ? {
                                    ...row,
                                    options: row.options.map((entry, entryIndex) => entryIndex === optionIndex ? { ...entry, menuItemId: event.target.value } : entry),
                                  } : row))}>
                                    <option value="">{t("restaurantSetup.chooseMenuItem", { defaultValue: "Choose a menu item" })}</option>
                                    {setup.menuItems.filter((item) => item.isAvailable && item.id !== editingMenuItem?.id && !item.comboGroups.length).map((item) => <option key={item.id} value={item.id}>{item.menuName || item.product.name}</option>)}
                                  </select>
                                </label>
                                <label className="grid gap-1 text-xs font-semibold">
                                  {t("restaurantSetup.componentQuantity", { defaultValue: "Quantity" })}
                                  <input className={fieldClass} type="number" min="1" max="99" step="1" value={option.quantity} onChange={(event) => setComboGroupDrafts((rows) => rows.map((row, index) => index === groupIndex ? {
                                    ...row,
                                    options: row.options.map((entry, entryIndex) => entryIndex === optionIndex ? { ...entry, quantity: event.target.value } : entry),
                                  } : row))} />
                                </label>
                                <button type="button" className={`${secondaryButtonClass} text-destructive`} disabled={group.options.length <= 1} onClick={() => setComboGroupDrafts((rows) => rows.map((row, index) => index === groupIndex ? { ...row, options: row.options.filter((_, entryIndex) => entryIndex !== optionIndex) } : row))}>
                                  <X className="size-4" /> {t("restaurantSetup.removeComboOption", { defaultValue: "Remove choice" })}
                                </button>
                              </div>
                            ))}
                            <button type="button" className={`${secondaryButtonClass} justify-self-start`} disabled={group.options.length >= 50} onClick={() => setComboGroupDrafts((rows) => rows.map((row, index) => index === groupIndex ? { ...row, options: [...row.options, { menuItemId: "", quantity: "1" }] } : row))}>
                              <Plus className="size-4" /> {t("restaurantSetup.addComboOption", { defaultValue: "Add choice" })}
                            </button>
                          </article>
                        ))}
                      </section>
                      <section className="grid gap-3 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900" aria-label={t("restaurantSetup.promotions")}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h4 className="font-semibold">{t("restaurantSetup.promotions")}</h4>
                            <p className="mt-1 text-xs text-slate-500">{t("restaurantSetup.promotionsHelp", { timeZone: setup.companyTimeZone })}</p>
                          </div>
                          <button
                            type="button"
                            className={secondaryButtonClass}
                            disabled={promotionDrafts.length >= 20}
                            onClick={() => setPromotionDrafts((rows) => [...rows, {
                              name: "",
                              kind: "percent",
                              value: "10",
                              weekdays: [],
                              startTime: "17:00",
                              endTime: "20:00",
                              isEnabled: true,
                              startsAt: null,
                              endsAt: null,
                            }])}
                          >
                            <Plus className="size-4" /> {t("restaurantSetup.addPromotion")}
                          </button>
                        </div>
                        {promotionDrafts.map((promotion, index) => (
                          <div key={promotion.id || index} className="grid gap-3 rounded-lg bg-slate-50 p-3 dark:bg-slate-950/50">
                            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.5fr)_minmax(8rem,0.8fr)_minmax(7rem,0.7fr)_minmax(7rem,0.7fr)_auto]">
                              <label className="grid gap-1 text-xs font-semibold">
                                {t("restaurantSetup.promotionName")}
                                <input className={fieldClass} maxLength={120} value={promotion.name} required onChange={(event) => setPromotionDrafts((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, name: event.target.value } : row))} />
                              </label>
                              <label className="grid gap-1 text-xs font-semibold">
                                {t("restaurantSetup.promotionType")}
                                <select className={fieldClass} value={promotion.kind} onChange={(event) => setPromotionDrafts((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, kind: event.target.value as PromotionDraft["kind"] } : row))}>
                                  <option value="percent">{t("restaurantSetup.percentOff")}</option>
                                  <option value="fixed_price">{t("restaurantSetup.fixedPrice")}</option>
                                </select>
                              </label>
                              <label className="grid gap-1 text-xs font-semibold">
                                {promotion.kind === "percent" ? t("restaurantSetup.discountPercent") : t("restaurantSetup.promotionPrice")}
                                <input className={fieldClass} type="number" min="0" max={promotion.kind === "percent" ? "100" : undefined} step="0.01" value={promotion.value} required onChange={(event) => setPromotionDrafts((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, value: event.target.value } : row))} />
                              </label>
                              <label className="grid gap-1 text-xs font-semibold">
                                {t("restaurantSetup.promotionStart")}
                                <input className={fieldClass} type="text" inputMode="numeric" placeholder="17:00" pattern="([01][0-9]|2[0-3]):[0-5][0-9]" value={promotion.startTime} required onChange={(event) => setPromotionDrafts((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, startTime: event.target.value } : row))} />
                              </label>
                              <label className="grid gap-1 text-xs font-semibold">
                                {t("restaurantSetup.promotionEnd")}
                                <input className={fieldClass} type="text" inputMode="numeric" placeholder="20:00 or 24:00" pattern="([01][0-9]|2[0-3]):[0-5][0-9]|24:00" value={promotion.endTime} required onChange={(event) => setPromotionDrafts((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, endTime: event.target.value } : row))} />
                              </label>
                            </div>
                            <fieldset className="grid gap-2">
                              <legend className="text-xs font-semibold">{t("restaurantSetup.promotionDays")}</legend>
                              <div className="flex flex-wrap gap-2">
                                {Array.from({ length: 7 }, (_, day) => (
                                  <label key={day} className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-2.5 py-2 text-xs font-medium">
                                    <input
                                      type="checkbox"
                                      checked={promotion.weekdays.includes(day)}
                                      onChange={(event) => setPromotionDrafts((rows) => rows.map((row, rowIndex) => rowIndex === index
                                        ? { ...row, weekdays: event.target.checked ? [...row.weekdays, day].sort() : row.weekdays.filter((entry) => entry !== day) }
                                        : row))}
                                    />
                                    {new Intl.DateTimeFormat(undefined, { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2023, 0, day + 1)))}
                                  </label>
                                ))}
                              </div>
                            </fieldset>
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <label className="inline-flex items-center gap-2 text-sm">
                                <input type="checkbox" checked={promotion.isEnabled} onChange={(event) => setPromotionDrafts((rows) => rows.map((row, rowIndex) => rowIndex === index ? { ...row, isEnabled: event.target.checked } : row))} />
                                {t("restaurantSetup.promotionEnabled")}
                              </label>
                              <button type="button" className="inline-flex items-center gap-1 text-sm font-semibold text-destructive" onClick={() => setPromotionDrafts((rows) => rows.filter((_, rowIndex) => rowIndex !== index))}>
                                <X className="size-4" /> {t("restaurantSetup.removePromotion")}
                              </button>
                            </div>
                          </div>
                        ))}
                      </section>
                      {activeGroups.length > 0 && (
                        <fieldset className="grid gap-2">
                          <legend className="mb-1 text-sm font-semibold">{t("restaurantSetup.modifiers")}</legend>
                          <div className="grid gap-2 sm:grid-cols-2">
                            {activeGroups.map((group) => {
                              const selected = modifierSelection[group.id] || false;
                              return (
                                <label key={group.id} className="flex items-start gap-3 rounded-lg border border-slate-200 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-900">
                                  <input
                                    type="checkbox"
                                    checked={selected}
                                    onChange={(event) => setModifierSelection((current) => ({
                                      ...current,
                                      [group.id]: event.target.checked,
                                    }))}
                                    className="mt-1 accent-cyan-700"
                                  />
                                  <span className="min-w-0 flex-1">
                                    <span className="block font-medium">{group.name}</span>
                                    <span className="block text-xs text-slate-500">{group.options.filter((option) => option.isActive).length} {t("restaurantSetup.choices")} · {group.selectionMode} · {group.isRequired ? t("restaurantSetup.required") : t("restaurantSetup.optional")}</span>
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        </fieldset>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        {!activeCategories.length && <span className="text-sm text-amber-700 dark:text-amber-300">{t("restaurantSetup.createCategoryFirst")}</span>}
                        <button className={primaryButtonClass} type="submit" disabled={mutation.isPending || (!editingMenuItem && !productId) || !activeCategories.length}>
                          {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                          {editingMenuItem ? t("restaurantSetup.saveChanges") : t("restaurantSetup.addToMenu")}
                        </button>
                      </div>
                    </form>

                    {setup.menuItems.length ? (
                      <div className="grid min-w-0 gap-3">
                        {setup.menuItems.map((item) => {
                          const isFavorite = (item.favoriteRegisterIds || []).includes(favoriteRegisterId);
                          return (
                            <article key={item.id} className="grid min-w-0 gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700 sm:grid-cols-[minmax(0,1fr)_auto]">
                              <div className="min-w-0">
                                <div className="break-words font-semibold text-slate-900 dark:text-slate-100">{item.menuName || item.product.name}</div>
                                {item.menuDescription && <div className="mt-1 break-words text-xs text-slate-500">{item.menuDescription}</div>}
                                <div className="text-xs text-slate-500">{item.product.sku}</div>
                                {item.barMeasure?.needsSetup && (
                                  <div className="mt-1 text-xs font-semibold text-amber-700 dark:text-amber-300">{t("restaurantSetup.barMeasureNeedsSetup")}</div>
                                )}
                                {item.activePromotion && (
                                  <div className="mt-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">{item.activePromotion.name}</div>
                                )}
                              </div>
                              <div className="flex min-w-0 flex-wrap items-start gap-x-3 gap-y-2 sm:justify-end">
                                {item.stationId === "bar" && favoriteRegisterId && (
                                  <button
                                    type="button"
                                    className="inline-flex max-w-full items-center gap-1 break-words text-left font-semibold text-amber-700 hover:underline dark:text-amber-300"
                                    aria-pressed={isFavorite}
                                    onClick={() => void toggleRegisterFavorite(item)}
                                    disabled={mutation.isPending}
                                  >
                                    <Star className="size-4 shrink-0" fill={isFavorite ? "currentColor" : "none"} />
                                    {isFavorite
                                      ? t("restaurantSetup.removeBarFavorite", { defaultValue: "Remove favorite" })
                                      : t("restaurantSetup.addBarFavorite", { defaultValue: "Bar favorite" })}
                                  </button>
                                )}
                                <button type="button" className="font-semibold text-cyan-700 hover:underline dark:text-cyan-300" onClick={() => editMenuItem(item)}>
                                  {t("restaurantSetup.edit")}
                                </button>
                                <button type="button" className="max-w-full break-words text-left font-semibold text-slate-600 hover:underline dark:text-slate-300" onClick={() => void updateMenuStatus(item, { isAvailable: !item.isAvailable })} disabled={mutation.isPending}>
                                  {item.isAvailable ? t("restaurantSetup.markUnavailable") : t("restaurantSetup.markAvailable")}
                                </button>
                              </div>
                              <dl className="grid min-w-0 grid-cols-2 gap-3 border-t border-slate-100 pt-3 text-sm dark:border-slate-800 sm:col-span-2 sm:grid-cols-4">
                                <div className="min-w-0">
                                  <dt className="text-xs text-slate-500">{t("restaurantSetup.category")}</dt>
                                  <dd className="break-words font-medium">{item.category.name}</dd>
                                </div>
                                <div className="min-w-0">
                                  <dt className="text-xs text-slate-500">{t("restaurantSetup.preparationStation")}</dt>
                                  <dd className="break-words font-medium">{item.station?.name || t("restaurantSetup.noPreparation")}</dd>
                                </div>
                                <div className="min-w-0">
                                  <dt className="text-xs text-slate-500">{t("restaurantSetup.price")}</dt>
                                  <dd className="font-semibold">
                                    {item.activePromotion && <span className="mr-1 text-xs text-slate-500 line-through">{priceText(item.activePromotion.baseUnitPrice, formatCurrency)}</span>}
                                    {priceText(item.currentPrice, formatCurrency)}
                                    {item.priceUsesProduct && <span className="mt-1 block text-xs font-normal text-amber-700 dark:text-amber-300">{t("restaurantSetup.usingProductPrice")}</span>}
                                  </dd>
                                </div>
                                <div className="min-w-0">
                                  <dt className="text-xs text-slate-500">{t("restaurantSetup.status")}</dt>
                                  <dd className="mt-1">
                                    <span className={`inline-flex max-w-full rounded-full px-2.5 py-1 text-xs font-semibold ${item.isAvailable ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"}`}>
                                      {item.isAvailable ? t("restaurantSetup.available") : t("restaurantSetup.unavailable")}
                                    </span>
                                  </dd>
                                </div>
                              </dl>
                            </article>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center dark:border-slate-700">
                        <Utensils className="mx-auto mb-3 h-7 w-7 text-slate-400" />
                        <p className="font-semibold">{t("restaurantSetup.noMenuItems")}</p>
                        <p className={`mt-1 ${mutedClass}`}>{t("restaurantSetup.noMenuItemsHelp")}</p>
                      </div>
                    )}
                  </section>
                </div>

                <section className={`${cardClass} min-h-0 xl:overflow-y-auto xl:overscroll-contain xl:pr-3`} aria-labelledby="restaurant-modifiers-title">
                  <div className="mb-4">
                    <h2 id="restaurant-modifiers-title" className="text-lg font-bold">{t("restaurantSetup.modifiers")}</h2>
                    <p className={mutedClass}>{t("restaurantSetup.modifiersDescription")}</p>
                  </div>
                  <form onSubmit={submitModifierGroup} className="grid gap-3 rounded-xl bg-slate-50 p-4 dark:bg-slate-950">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-semibold">{editingGroup ? t("restaurantSetup.editModifierGroup") : t("restaurantSetup.newModifierGroup")}</h3>
                      {editingGroup && <button type="button" onClick={resetGroupForm} className="text-sm font-semibold text-cyan-700 hover:underline dark:text-cyan-300">{t("restaurantSetup.cancel")}</button>}
                    </div>
                    <label className="grid gap-1.5 text-sm font-medium">
                      {t("restaurantSetup.groupName")}
                      <input className={fieldClass} value={groupName} onChange={(event) => setGroupName(event.target.value)} maxLength={120} required />
                    </label>
                    <label className="grid gap-1.5 text-sm font-medium">
                      {t("restaurantSetup.selectionMode")}
                      <select className={fieldClass} value={groupSelectionMode} onChange={(event) => setGroupSelectionMode(event.target.value as "single" | "multiple")}>
                        <option value="single">{t("restaurantSetup.singleChoice")}</option>
                        <option value="multiple">{t("restaurantSetup.multipleChoices")}</option>
                      </select>
                    </label>
                    <label className="flex items-center gap-2 text-sm font-medium">
                      <input
                        type="checkbox"
                        checked={groupRequired}
                        onChange={(event) => setGroupRequired(event.target.checked)}
                        className="accent-cyan-700"
                      />
                      {t("restaurantSetup.required")}
                    </label>
                    <p className="text-xs text-slate-500">
                      {groupSelectionMode === "single"
                        ? t("restaurantSetup.singleRule")
                        : t("restaurantSetup.multipleRule")}
                    </p>
                    <div className="grid gap-2">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold">{t("restaurantSetup.choices")}</span>
                        <button type="button" className="text-sm font-semibold text-cyan-700 hover:underline dark:text-cyan-300" onClick={() => setOptionDrafts((options) => [...options, { name: "", priceDelta: "0", sortOrder: options.length, isActive: true, stockEffects: [] }])}>
                          + {t("restaurantSetup.addChoice")}
                        </button>
                      </div>
                      {optionDrafts.map((option, index) => (
                        <div key={option.id || `new-${index}`} className={`grid min-w-0 gap-3 rounded-lg border border-border p-3 ${!option.isActive ? "opacity-50" : ""}`}>
                          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_5rem_auto] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_7rem_auto]">
                            <input
                              className={fieldClass}
                              value={option.name}
                              onChange={(event) => setOptionDrafts((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item))}
                              maxLength={120}
                              placeholder={t("restaurantSetup.choiceName")}
                              aria-label={`${t("restaurantSetup.choiceName")} ${index + 1}`}
                              required={option.isActive}
                              disabled={!option.isActive}
                            />
                            <input
                              className={fieldClass}
                              value={option.priceDelta}
                              onChange={(event) => setOptionDrafts((current) => current.map((item, itemIndex) => itemIndex === index ? { ...item, priceDelta: event.target.value } : item))}
                              inputMode="decimal"
                              aria-label={`${t("restaurantSetup.extraPrice")} ${index + 1}`}
                              title={t("restaurantSetup.extraPrice")}
                              disabled={!option.isActive}
                            />
                            <button
                              type="button"
                              className="rounded-lg p-2 text-slate-500 hover:bg-slate-200 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
                              aria-label={option.isActive ? t("restaurantSetup.removeChoice") : t("restaurantSetup.restoreChoice")}
                              onClick={() => setOptionDrafts((current) => option.id
                                ? current.map((item, itemIndex) => itemIndex === index ? { ...item, isActive: !item.isActive } : item)
                                : current.filter((_, itemIndex) => itemIndex !== index))}
                            >
                              {option.id && !option.isActive ? <Plus className="h-4 w-4" /> : <X className="h-4 w-4" />}
                            </button>
                          </div>
                          <div className="grid gap-2">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <span className="text-xs font-semibold">{t("restaurantSetup.stockEffects")}</span>
                                <p className="text-xs text-slate-500">{t("restaurantSetup.stockEffectsHelp")}</p>
                              </div>
                              <button
                                type="button"
                                className="text-xs font-semibold text-cyan-700 hover:underline dark:text-cyan-300"
                                disabled={!option.isActive}
                                onClick={() => setOptionDrafts((current) => current.map((item, itemIndex) => itemIndex === index
                                  ? { ...item, stockEffects: [...item.stockEffects, { productId: "", effectType: "consume", quantity: "", unitCode: "base" }] }
                                  : item))}
                              >
                                + {t("restaurantSetup.addStockEffect")}
                              </button>
                            </div>
                            {option.stockEffects.map((effect, effectIndex) => {
                              const effectProduct = stockProducts.find((product) => product.id === effect.productId);
                              return (
                                <div key={`${option.id || index}-${effectIndex}`} className="grid min-w-0 gap-2 rounded-lg bg-background p-2 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.3fr)_minmax(8rem,0.8fr)_minmax(7rem,0.7fr)_minmax(8rem,0.8fr)_auto]">
                                  <select
                                    className={fieldClass}
                                    value={effect.productId}
                                    aria-label={`${t("restaurantSetup.stockEffectProduct")} ${index + 1}.${effectIndex + 1}`}
                                    required
                                    disabled={!option.isActive}
                                    onChange={(event) => setOptionDrafts((current) => current.map((item, itemIndex) => itemIndex === index
                                      ? { ...item, stockEffects: item.stockEffects.map((row, rowIndex) => rowIndex === effectIndex
                                        ? { ...row, productId: event.target.value, unitCode: "base" }
                                        : row) }
                                      : item))}
                                  >
                                    <option value="">{t("restaurantSetup.chooseStockItem")}</option>
                                    {stockProducts.map((product) => <option key={product.id} value={product.id}>{product.name} · {product.unit}</option>)}
                                  </select>
                                  <select
                                    className={fieldClass}
                                    value={effect.effectType}
                                    aria-label={`${t("restaurantSetup.stockEffectAction")} ${index + 1}.${effectIndex + 1}`}
                                    disabled={!option.isActive}
                                    onChange={(event) => setOptionDrafts((current) => current.map((item, itemIndex) => itemIndex === index
                                      ? { ...item, stockEffects: item.stockEffects.map((row, rowIndex) => rowIndex === effectIndex
                                        ? { ...row, effectType: event.target.value as "consume" | "remove" }
                                        : row) }
                                      : item))}
                                  >
                                    <option value="consume">{t("restaurantSetup.consumeStock")}</option>
                                    <option value="remove">{t("restaurantSetup.removeFromRecipe")}</option>
                                  </select>
                                  <input
                                    className={fieldClass}
                                    type="number"
                                    min="0.000001"
                                    step="0.000001"
                                    value={effect.quantity}
                                    aria-label={`${t("restaurantSetup.stockEffectQuantity")} ${index + 1}.${effectIndex + 1}`}
                                    required
                                    disabled={!option.isActive}
                                    onChange={(event) => setOptionDrafts((current) => current.map((item, itemIndex) => itemIndex === index
                                      ? { ...item, stockEffects: item.stockEffects.map((row, rowIndex) => rowIndex === effectIndex
                                        ? { ...row, quantity: event.target.value }
                                        : row) }
                                      : item))}
                                  />
                                  <select
                                    className={fieldClass}
                                    value={effect.unitCode}
                                    aria-label={`${t("restaurantSetup.stockEffectUnit")} ${index + 1}.${effectIndex + 1}`}
                                    required
                                    disabled={!option.isActive || !effectProduct}
                                    onChange={(event) => setOptionDrafts((current) => current.map((item, itemIndex) => itemIndex === index
                                      ? { ...item, stockEffects: item.stockEffects.map((row, rowIndex) => rowIndex === effectIndex
                                        ? { ...row, unitCode: event.target.value }
                                        : row) }
                                      : item))}
                                  >
                                    <option value="base">{effectProduct?.unit || t("restaurantSetup.baseUnit")}</option>
                                    {effectProduct?.purchaseUnits.map((unit) => (
                                      <option key={unit.code} value={unit.code}>{unit.label} · {unit.baseQuantity} {effectProduct.unit}</option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    className="min-h-10 rounded-lg px-2 text-xs font-semibold text-destructive hover:bg-destructive/10"
                                    aria-label={`${t("restaurantSetup.removeStockEffect")} ${index + 1}.${effectIndex + 1}`}
                                    disabled={!option.isActive}
                                    onClick={() => setOptionDrafts((current) => current.map((item, itemIndex) => itemIndex === index
                                      ? { ...item, stockEffects: item.stockEffects.filter((_, rowIndex) => rowIndex !== effectIndex) }
                                      : item))}
                                  >
                                    <X className="mx-auto h-4 w-4" />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                    <button className={primaryButtonClass} type="submit" disabled={mutation.isPending || !groupName.trim()}>
                      {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                      {editingGroup ? t("restaurantSetup.saveChanges") : t("restaurantSetup.saveGroup")}
                    </button>
                  </form>
                  <div className="mt-4 space-y-2">
                    {setup.modifierGroups.map((group) => (
                      <div key={group.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                        <div className="min-w-0">
                          <div className={`truncate font-semibold ${group.isActive ? "" : "text-slate-400 line-through"}`}>{group.name}</div>
                          <div className="text-xs text-slate-500">
                            {group.options.filter((option) => option.isActive).length} {t("restaurantSetup.choices")} · {group.selectionMode} · {group.isRequired ? t("restaurantSetup.required") : t("restaurantSetup.optional")}
                          </div>
                        </div>
                        <div className="flex shrink-0 gap-3 text-sm">
                          <button type="button" className="font-semibold text-cyan-700 hover:underline dark:text-cyan-300" onClick={() => beginEditGroup(group)}>{t("restaurantSetup.edit")}</button>
                          <button type="button" className="font-semibold text-slate-600 hover:underline dark:text-slate-300" onClick={() => void updateGroupStatus(group, !group.isActive)} disabled={mutation.isPending}>
                            {group.isActive ? t("restaurantSetup.archive") : t("restaurantSetup.restore")}
                          </button>
                        </div>
                      </div>
                    ))}
                    {!setup.modifierGroups.length && <p className={mutedClass}>{t("restaurantSetup.noModifierGroups")}</p>}
                  </div>
                </section>
              </div>
            )}

            {activeTab === "stations" && (
              <section className={cardClass} aria-labelledby="restaurant-stations-title">
                <div className="mb-5">
                  <h2 id="restaurant-stations-title" className="text-lg font-bold">{t("restaurantSetup.stations")}</h2>
                  <p className={mutedClass}>{t("restaurantSetup.stationsDescription")}</p>
                </div>
                <div className="restaurant-floor-area-grid grid gap-4 lg:grid-cols-2">
                  {activeStations.map((station: RestaurantPreparationStation) => (
                    <div key={station.id} className="rounded-2xl border border-slate-200 p-5 dark:border-slate-700">
                      <div className="mb-4 flex items-center gap-3">
                        <div className="rounded-xl bg-cyan-100 p-3 text-cyan-800 dark:bg-cyan-950 dark:text-cyan-200">
                          {station.code === "KITCHEN" ? <ChefHat className="h-5 w-5" /> : station.code === "GRILL" ? <Flame className="h-5 w-5" /> : <Utensils className="h-5 w-5" />}
                        </div>
                        <div>
                          <h3 className="font-bold">{station.displayLabel}</h3>
                          <p className="text-xs uppercase tracking-wide text-slate-500">{station.code}</p>
                        </div>
                      </div>
                      <p className="mt-3 text-xs leading-5 text-slate-500 dark:text-slate-400">{t("restaurantSetup.displayPairingNote")}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {activeTab === "floor" && (
              <div className="space-y-6">
                <section className={cardClass} aria-labelledby="restaurant-floor-title">
                  <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <h2 id="restaurant-floor-title" className="text-lg font-bold">{t("restaurantSetup.floor")}</h2>
                      <p className={mutedClass}>{t("restaurantSetup.floorDescription")}</p>
                    </div>
                    <form onSubmit={submitArea} className="flex w-full gap-2 sm:w-auto">
                      <input
                        className={`${fieldClass} min-w-0 sm:w-56`}
                        value={areaName}
                        onChange={(event) => setAreaName(event.target.value)}
                        maxLength={80}
                        placeholder={t("restaurantSetup.areaName")}
                        aria-label={t("restaurantSetup.areaName")}
                        required
                      />
                      <button className={primaryButtonClass} type="submit" disabled={mutation.isPending}>
                        <Plus className="h-4 w-4" /> {t("restaurantSetup.addArea")}
                      </button>
                    </form>
                  </div>
                  {setup.areas.length ? (
                    <div className="grid gap-4 lg:grid-cols-2">
                      {setup.areas.map((area: RestaurantFloorArea) => (
                        <div key={area.id} className={`rounded-2xl border p-4 ${area.isActive ? "border-slate-200 dark:border-slate-700" : "border-slate-200 opacity-60 dark:border-slate-800"}`}>
                          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                            {editingArea?.id === area.id ? (
                              <form onSubmit={submitAreaEdit} className="flex flex-1 gap-2">
                                <input className={fieldClass} value={editingArea.name} onChange={(event) => setEditingArea({ ...editingArea, name: event.target.value })} maxLength={80} required />
                                <button type="submit" className={secondaryButtonClass} disabled={mutation.isPending}>{t("restaurantSetup.save")}</button>
                              </form>
                            ) : (
                              <h3 className="text-base font-bold">{area.name}</h3>
                            )}
                            <div className="flex gap-3 text-sm">
                              <button type="button" className="font-semibold text-cyan-700 hover:underline dark:text-cyan-300" onClick={() => setEditingArea({ id: area.id, name: area.name })}>{t("restaurantSetup.edit")}</button>
                              <button type="button" className="font-semibold text-slate-600 hover:underline dark:text-slate-300" onClick={() => void runSave(() => updateRestaurantFloorArea(area.id, { isActive: !area.isActive }, accessToken, companyId))} disabled={mutation.isPending}>
                                {area.isActive ? t("restaurantSetup.archive") : t("restaurantSetup.restore")}
                              </button>
                            </div>
                          </div>
                          <div className="space-y-2">
                            {area.tables.map((table: RestaurantFloorTable) => (
                              <div key={table.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm dark:bg-slate-950">
                                {editingTable?.id === table.id ? (
                                  <form onSubmit={submitTableEdit} className="grid flex-1 grid-cols-[minmax(0,1fr)_5rem_auto] gap-2">
                                        <input className={fieldClass} value={editingTable.name} onChange={(event) => setEditingTable({ ...editingTable, name: event.target.value })} maxLength={40} required />
                                        <input className={fieldClass} value={editingTable.seats} onChange={(event) => setEditingTable({ ...editingTable, seats: event.target.value })} type="number" min={1} max={100} required aria-label={t("restaurantSetup.seats")} />
                                    <button type="submit" className={secondaryButtonClass} disabled={mutation.isPending}>{t("restaurantSetup.save")}</button>
                                  </form>
                                ) : (
                                  <>
                                    <span className="font-medium">
                                      {table.name}
                                      <span className="font-normal text-slate-500"> · {table.seats} {t("restaurantSetup.seats")} · {tableStateLabel(table.state)}</span>
                                    </span>
                                    <div className="flex gap-3">
                                      <button
                                        type="button"
                                        className="font-semibold text-cyan-700 hover:underline disabled:cursor-not-allowed disabled:text-slate-400 dark:text-cyan-300"
                                        onClick={() => setEditingTable({ id: table.id, name: table.name, seats: String(table.seats) })}
                                        disabled={mutation.isPending || table.state !== "free" || table.guestCount > 0}
                                      >
                                        {t("restaurantSetup.edit")}
                                      </button>
                                    </div>
                                  </>
                                )}
                              </div>
                            ))}
                            {!area.tables.length && <p className="py-2 text-sm text-slate-500">{t("restaurantSetup.noTables")}</p>}
                          </div>
                          {area.isActive && (
                            <form onSubmit={(event) => void submitTable(event, area.id)} className="mt-4 grid grid-cols-[minmax(0,1fr)_5rem_auto] gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
                              <input
                                className={fieldClass}
                                value={tableDraft[area.id]?.name || ""}
                                onChange={(event) => setTableDraft((current) => ({ ...current, [area.id]: { name: event.target.value, seats: current[area.id]?.seats || "2" } }))}
                                maxLength={40}
                                placeholder={t("restaurantSetup.tableName")}
                                aria-label={t("restaurantSetup.tableName")}
                                required
                              />
                              <input
                                className={fieldClass}
                                value={tableDraft[area.id]?.seats || "2"}
                                onChange={(event) => setTableDraft((current) => ({ ...current, [area.id]: { name: current[area.id]?.name || "", seats: event.target.value } }))}
                                type="number"
                                min={1}
                                max={100}
                                aria-label={t("restaurantSetup.seats")}
                                required
                              />
                              <button className={secondaryButtonClass} type="submit" disabled={mutation.isPending}><Plus className="h-4 w-4" />{t("restaurantSetup.addTable")}</button>
                            </form>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center dark:border-slate-700">
                      <p className="font-semibold">{t("restaurantSetup.noAreas")}</p>
                      <p className={`mt-1 ${mutedClass}`}>{t("restaurantSetup.noAreasHelp")}</p>
                    </div>
                  )}
                </section>
              </div>
            )}
          </>
        ) : null}
      </main>
    </Layout>
  );
}
