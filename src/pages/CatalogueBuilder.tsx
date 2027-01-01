import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Download,
  FileText,
  Loader2,
  MessageCircle,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { AuthorityStatusBadges } from "@/components/catalogueAuthority/AuthorityStatusBadges";
import { LoadFailed } from "@/components/LoadFailed";
import { MediaPreviewImage } from "@/components/MediaPreviewImage";
import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  addProductToCollection,
  createCollection,
  getCollectionsPersistenceSource,
  listCollectionItems,
  listCollections,
  removeProductFromCollection,
  reorderCollectionItems,
  updateCollectionItem,
} from "@/features/catalogueBuilder/collectionStore";
import {
  downloadCataloguePdf,
  exportPrintCataloguePdf,
} from "@/features/catalogueBuilder/pdfExport";
import {
  buildPrintComposition,
  validateCompositionForPrint,
} from "@/features/catalogueBuilder/printComposition";
import {
  createPrintCatalogueSnapshot,
  listPrintSnapshots,
  regenerateFromSnapshot,
  savePrintSnapshot,
} from "@/features/catalogueBuilder/printSnapshot";
import {
  compatibleTemplatesForCollection,
  defaultTemplateForCollectionType,
  getPrintTemplate,
  isTemplateCompatibleWithCollection,
  type PrintTemplateId,
} from "@/features/catalogueBuilder/printTemplates";
import { buildCatalogueProductCard } from "@/features/catalogueBuilder/productCardBuilder";
import { isSelectedCatalogueProductAvailable } from "@/features/catalogueBuilder/productSelection";
import {
  diffAgainstTemplate,
  planTemplateClone,
  summarizeDiff,
} from "@/features/catalogueBuilder/templateClone";
import {
  CATALOGUE_COLLECTION_TYPES,
  type CatalogueCollectionItemRow,
  type CatalogueCollectionRow,
  type CatalogueCollectionType,
  type CatalogueProductCard,
} from "@/features/catalogueBuilder/types";
import { generateWhatsAppMiniCatalogueText } from "@/features/catalogueBuilder/whatsappPreview";
import {
  fetchProductAuthorityBundle,
  fetchProductsForMasterList,
} from "@/features/productMaster/productListFetch";
import {
  productDisplayName,
  productVisibleInActiveView,
} from "@/features/productMaster/productListModel";
import {
  getCollectionsLoadFailure,
  isCatalogueCollectionAuthoringAvailable,
} from "@/lib/catalogueAuthority/dataSource";
import { plainError } from "@/lib/plainError";
import { resolveProductCardHeroUrl } from "@/lib/productImage";
import { formatSupabaseFailure } from "@/lib/supabase/diagnostics";

const COLLECTION_TYPE_LABELS: Record<CatalogueCollectionType, string> = {
  b2b_catalogue: "B2B Catalogue",
  retail_catalogue: "Retail Catalogue",
  export_catalogue: "Export Catalogue",
  franchise_catalogue: "Franchise Catalogue",
  wedding_catalogue: "Wedding Catalogue",
  corporate_catalogue: "Corporate Catalogue",
  whatsapp_mini_catalogue: "WhatsApp Mini",
  qr_exhibition_catalogue: "QR / Exhibition",
  seasonal_catalogue: "Seasonal Catalogue",
};

export default function CatalogueBuilder() {
  const [searchParams] = useSearchParams();
  const requestedProductId = searchParams.get("product")?.trim() ?? "";
  const [collections, setCollections] = useState<CatalogueCollectionRow[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [lockConfirmed, setLockConfirmed] = useState(false);
  const [cloneSource, setCloneSource] = useState<{
    cloneId: string;
    templateTitle: string;
    templateItems: CatalogueCollectionItemRow[];
  } | null>(null);
  const [items, setItems] = useState<CatalogueCollectionItemRow[]>([]);
  const [itemsLoadedFor, setItemsLoadedFor] = useState<string | null>(null);
  const [products, setProducts] = useState<Array<Record<string, unknown> & { id: string }>>([]);
  const [authorityBundle, setAuthorityBundle] = useState<Awaited<
    ReturnType<typeof fetchProductAuthorityBundle>
  > | null>(null);
  const [loading, setLoading] = useState(true);
  const [newTitle, setNewTitle] = useState("");
  const [newType, setNewType] = useState<CatalogueCollectionType>("b2b_catalogue");
  const [templateId, setTemplateId] = useState<PrintTemplateId>("b2b_classic");
  const [addProductId, setAddProductId] = useState("");
  const [whatsappText, setWhatsappText] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [snapshots, setSnapshots] = useState<ReturnType<typeof listPrintSnapshots>>([]);
  const prevActiveIdRef = useRef<string | null>(null);

  const activeCollection = useMemo(
    () => collections.find((c) => c.id === activeId) ?? null,
    [collections, activeId],
  );
  const persistenceSource = getCollectionsPersistenceSource();
  const loadFailure = getCollectionsLoadFailure();
  const collectionsAvailable = isCatalogueCollectionAuthoringAvailable(persistenceSource);

  const [dataFailed, setDataFailed] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setDataFailed(false);
    try {
      const [cols, prodRes, bundle] = await Promise.all([
        listCollections(),
        fetchProductsForMasterList({ showArchived: false }),
        fetchProductAuthorityBundle(),
      ]);
      if (prodRes.error) {
        throw new Error(prodRes.error);
      }
      setCollections(cols);
      setProducts(
        prodRes.products.filter((p) => productVisibleInActiveView(p)) as Array<
          Record<string, unknown> & { id: string }
        >,
      );
      setAuthorityBundle(bundle);
      setActiveId((current) => {
        if (current && cols.some((c) => c.id === current)) return current;
        return cols[0]?.id ?? null;
      });
    } catch (e) {
      setDataFailed(true);
      toast.error(e instanceof Error ? e.message : "Failed to load catalogue builder data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    let cancelled = false;

    if (!activeId) {
      setItems([]);
      setItemsLoadedFor(null);
      setSnapshots([]);
      setWhatsappText(null);
      return;
    }

    setItems([]);
    setItemsLoadedFor(null);
    setWhatsappText(null);
    void listCollectionItems(activeId).then((next) => {
      if (!cancelled) {
        setItems(next);
        setItemsLoadedFor(activeId);
      }
    });
    setSnapshots(listPrintSnapshots(activeId));

    return () => {
      cancelled = true;
    };
  }, [activeId]);

  useEffect(() => {
    if (!activeCollection) return;
    if (prevActiveIdRef.current !== activeCollection.id) {
      setTemplateId(defaultTemplateForCollectionType(activeCollection.catalogue_type));
      prevActiveIdRef.current = activeCollection.id;
    }
  }, [activeCollection]);

  const productCards: CatalogueProductCard[] = useMemo(() => {
    if (!authorityBundle) return [];
    const productMap = new Map(products.map((p) => [p.id, p]));
    return items
      .map((item) => {
        const product = productMap.get(item.product_id);
        if (!product) return null;
        return buildCatalogueProductCard({
          product,
          item,
          mediaRows: authorityBundle.mediaByProduct[item.product_id],
          pricingRows: authorityBundle.pricingByProduct[item.product_id],
          moqRows: authorityBundle.moqByProduct[item.product_id],
          catalogueVersionStatus:
            authorityBundle.catalogueVersionStatusByProduct[item.product_id] ?? null,
          channel: activeCollection?.channel,
        });
      })
      .filter(Boolean) as CatalogueProductCard[];
  }, [items, products, authorityBundle, activeCollection?.channel]);

  const composition = useMemo(() => {
    if (!activeCollection) return null;
    return buildPrintComposition({
      collection: activeCollection,
      items,
      cards: productCards,
      templateId,
    });
  }, [activeCollection, items, productCards, templateId]);

  const printValidation = useMemo(() => {
    if (!composition) return null;
    return validateCompositionForPrint(composition, productCards);
  }, [composition, productCards]);

  const availableProducts = useMemo(() => {
    const inCollection = new Set(items.map((i) => i.product_id));
    return products.filter((p) => !inCollection.has(p.id));
  }, [products, items]);

  const canAddSelectedProduct = isSelectedCatalogueProductAvailable(
    addProductId,
    availableProducts,
    activeId,
    itemsLoadedFor,
  );

  // Switching collections may make a previously selected product unavailable.
  // Clear the stale selection only after that collection has actually loaded.
  useEffect(() => {
    if (!activeId || itemsLoadedFor !== activeId || !addProductId || canAddSelectedProduct) {
      return;
    }
    setAddProductId("");
  }, [activeId, itemsLoadedFor, addProductId, canAddSelectedProduct]);

  useEffect(() => {
    if (
      !requestedProductId ||
      !activeId ||
      itemsLoadedFor !== activeId ||
      addProductId ||
      !availableProducts.some((product) => product.id === requestedProductId)
    ) {
      return;
    }
    setAddProductId(requestedProductId);
  }, [requestedProductId, activeId, itemsLoadedFor, addProductId, availableProducts]);

  const handleCreateCollection = async () => {
    if (!collectionsAvailable) {
      toast.error(
        "Catalogue collections are unavailable until the governed Core contract is deployed.",
      );
      return;
    }
    if (!newTitle.trim()) {
      toast.error("Enter a collection title");
      return;
    }
    try {
      const col = await createCollection({
        title: newTitle.trim(),
        catalogue_type: newType,
      });
      setCollections((prev) => [col, ...prev]);
      setActiveId(col.id);
      setNewTitle("");
      toast.success("Collection created");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create collection");
    }
  };

  const handleCloneAsDraft = async () => {
    if (!collectionsAvailable || !activeCollection) return;
    const plan = planTemplateClone(activeCollection, items, {
      assetProtectionLockConfirmed: lockConfirmed,
    });
    if (!plan.ok) {
      toast.error(plan.message);
      return;
    }
    try {
      const copy = await createCollection({
        title: plan.title,
        catalogue_type: activeCollection.catalogue_type,
        channel: activeCollection.channel,
      });
      for (const item of plan.items) {
        await addProductToCollection({
          collectionId: copy.id,
          productId: item.product_id,
          sortOrder: item.sort_order,
          isFeatured: item.is_featured,
        });
      }
      setCloneSource({
        cloneId: copy.id,
        templateTitle: activeCollection.title,
        templateItems: items,
      });
      setCollections((prev) => [copy, ...prev]);
      setActiveId(copy.id);
      setLockConfirmed(false);
      toast.success("Draft copy created. Promotion and print validation still apply.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not clone collection");
    }
  };

  const cloneDiff =
    cloneSource && activeId === cloneSource.cloneId
      ? diffAgainstTemplate(cloneSource.templateItems, items)
      : null;

  const handleAddProduct = async () => {
    if (!collectionsAvailable || !activeId || !canAddSelectedProduct) return;
    try {
      await addProductToCollection({ collectionId: activeId, productId: addProductId });
      const next = await listCollectionItems(activeId);
      setItems(next);
      setAddProductId("");
      toast.success("Product added");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not add product");
    }
  };

  const handleRemove = async (productId: string) => {
    if (!collectionsAvailable || !activeId) return;
    try {
      await removeProductFromCollection(activeId, productId);
      setItems(await listCollectionItems(activeId));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not remove product");
    }
  };

  const moveProduct = async (productId: string, direction: -1 | 1) => {
    if (!collectionsAvailable || !activeId) return;
    const ids = items
      .slice()
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((i) => i.product_id);
    const idx = ids.indexOf(productId);
    const swap = idx + direction;
    if (swap < 0 || swap >= ids.length) return;
    [ids[idx], ids[swap]] = [ids[swap], ids[idx]];
    try {
      await reorderCollectionItems(activeId, ids);
      setItems(await listCollectionItems(activeId));
    } catch (e) {
      setItems(await listCollectionItems(activeId));
      toast.error(e instanceof Error ? e.message : "Could not reorder products");
    }
  };

  const handlePriceVisibility = async (
    productId: string,
    visibility: CatalogueCollectionItemRow["price_visibility"],
  ) => {
    if (!collectionsAvailable || !activeId) return;
    try {
      await updateCollectionItem(activeId, productId, { price_visibility: visibility });
      setItems(await listCollectionItems(activeId));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update price visibility");
    }
  };

  const handleWhatsAppPreview = () => {
    if (!activeCollection) return;
    setWhatsappText(
      generateWhatsAppMiniCatalogueText({
        title: activeCollection.title,
        products: productCards,
      }),
    );
  };

  const compatibleTemplates = useMemo(
    () =>
      activeCollection ? compatibleTemplatesForCollection(activeCollection.catalogue_type) : [],
    [activeCollection],
  );

  const templateCompatible = activeCollection
    ? isTemplateCompatibleWithCollection(templateId, activeCollection.catalogue_type)
    : true;

  const handleExportPdf = async () => {
    if (!composition || !activeCollection) return;
    if (printValidation && printValidation.ok !== true) {
      toast.error("Resolve print validation blockers before exporting production PDF");
      return;
    }
    if (!templateCompatible) {
      toast.error("Selected template is not compatible with this collection variant");
      return;
    }
    setExporting(true);
    try {
      const existing = listPrintSnapshots(activeCollection.id);
      const snapshot = createPrintCatalogueSnapshot({
        collection: activeCollection,
        items,
        cards: productCards,
        templateId,
        composition,
        existingVersions: existing,
      });
      savePrintSnapshot(snapshot);
      setSnapshots(listPrintSnapshots(activeCollection.id));

      const frozen = regenerateFromSnapshot(snapshot);
      const blob = await exportPrintCataloguePdf({
        composition: frozen.composition,
        templateId: frozen.templateId,
        snapshot,
      });
      downloadCataloguePdf(blob, `${activeCollection.slug}-v${snapshot.versionNumber}.pdf`);
      toast.success(`Print PDF v${snapshot.versionNumber} exported (${snapshot.contentHash})`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "PDF export failed");
    } finally {
      setExporting(false);
    }
  };

  const template = getPrintTemplate(templateId);

  return (
    <>
      <PageHeader
        title="Print Catalogue Builder"
        subtitle="Choose products and a layout, decide which prices show, check the pages, then make the PDF."
        actions={
          <Button variant="outline" size="sm" onClick={refresh} disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-1 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        }
      />

      <div className="mb-6 space-y-3">
        <AuthorityStatusBadges
          show={{
            local_only: persistenceSource === "local_only",
            not_synced_to_central: persistenceSource !== "supabase",
            central_live_write_disabled: true,
          }}
        />
        {loadFailure && (
          <div className="rounded-md border border-warning/40 bg-warning/5 p-3 text-sm flex gap-2">
            <AlertTriangle className="h-4 w-4 text-warning shrink-0 mt-0.5" />
            <span>
              Saved collections could not be loaded. {plainError(loadFailure)}
              {persistenceSource === "local_only" && " Showing the copy saved in this browser."}
            </span>
          </div>
        )}
        {!collectionsAvailable && (
          <div className="rounded-md border border-warning/40 bg-warning/5 p-3 text-sm flex gap-2">
            <AlertTriangle className="h-4 w-4 text-warning shrink-0 mt-0.5" />
            <span>
              Collection authoring is unavailable.{" "}
              {loadFailure
                ? formatSupabaseFailure(loadFailure)
                : "The governed Core collection contract could not be verified."}{" "}
              Product editing and approved per-product catalogue snapshots remain available; no
              browser-local collection will be created in production.
            </span>
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
        <aside className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle as="h2" className="text-base">
                Collections
              </CardTitle>
              <CardDescription>Select or create a catalogue collection</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {collections.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setActiveId(c.id)}
                    className={`w-full text-left rounded-md border p-2 text-sm transition-colors ${
                      c.id === activeId ? "border-accent bg-accent/5" : "hover:bg-muted/50"
                    }`}
                  >
                    <div className="font-medium truncate">{c.title}</div>
                    <div className="text-xs text-muted-foreground">
                      {COLLECTION_TYPE_LABELS[c.catalogue_type]} · {c.status}
                    </div>
                  </button>
                ))}
                {!collections.length && !loading && dataFailed && (
                  <LoadFailed
                    what="your collections"
                    onRetry={() => {
                      void refresh();
                    }}
                  />
                )}
                {!collections.length && !loading && !dataFailed && (
                  <p className="text-sm text-muted-foreground">No collections yet.</p>
                )}
              </div>
              <div className="border-t pt-3 space-y-2">
                <Input
                  aria-label="New collection title"
                  placeholder="New collection title"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                />
                <Select
                  value={newType}
                  onValueChange={(v) => setNewType(v as CatalogueCollectionType)}
                >
                  <SelectTrigger aria-label="Collection type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATALOGUE_COLLECTION_TYPES.map((t) => (
                      <SelectItem key={t} value={t}>
                        {COLLECTION_TYPE_LABELS[t]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  className="w-full"
                  size="sm"
                  onClick={handleCreateCollection}
                  disabled={loading || !collectionsAvailable}
                >
                  <Plus className="h-4 w-4 mr-1" />
                  Create collection
                </Button>
                {activeCollection && (
                  <div className="space-y-2 border-t pt-3" data-testid="clone-template">
                    <p className="type-eyebrow text-muted-foreground">Template</p>
                    <label className="type-caption flex items-start gap-2">
                      <input
                        type="checkbox"
                        checked={lockConfirmed}
                        onChange={(e) => {
                          setLockConfirmed(e.target.checked);
                        }}
                      />
                      <span>
                        The copy keeps the Zero-Modification Asset Protection Lock; no imagery is
                        changed.
                      </span>
                    </label>
                    <Button
                      className="w-full"
                      size="sm"
                      variant="outline"
                      onClick={handleCloneAsDraft}
                      disabled={loading || !collectionsAvailable}
                    >
                      Clone as draft
                    </Button>
                    <p className="type-caption text-muted-foreground">
                      Only an approved (published) collection can be cloned. The copy is a draft
                      with the same products and order; share links, overrides and print versions
                      are not copied.
                    </p>
                    {cloneDiff && (
                      <div role="status" aria-live="polite" className="type-meta space-y-1">
                        <p>Compared with “{cloneSource?.templateTitle}”</p>
                        {summarizeDiff(cloneDiff.counts).map((row) => (
                          <p key={row.marker} className="tabular-nums">
                            {row.label}: {row.count}
                          </p>
                        ))}
                        {summarizeDiff(cloneDiff.counts).length === 0 && (
                          <p>No changes from the template yet.</p>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {snapshots.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle as="h2" className="text-base">
                  Print versions
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-xs">
                {snapshots.slice(0, 5).map((s) => (
                  <div key={s.snapshotId} className="rounded border p-2">
                    <div className="font-medium">v{s.versionNumber}</div>
                    <div className="text-muted-foreground font-mono">{s.contentHash}</div>
                    <div className="text-muted-foreground">
                      {new Date(s.createdAt).toLocaleString()}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </aside>

        <div className="space-y-6">
          {!activeCollection ? (
            <Card>
              <CardContent className="py-12 text-center text-muted-foreground">
                {collectionsAvailable
                  ? "Create or select a collection to start building a print catalogue."
                  : "Collection authoring is blocked until the governed Core collection contract is deployed."}
              </CardContent>
            </Card>
          ) : (
            <>
              <Card>
                <CardHeader>
                  <CardTitle as="h2">{activeCollection.title}</CardTitle>
                  <CardDescription>
                    {COLLECTION_TYPE_LABELS[activeCollection.catalogue_type]} · {items.length}{" "}
                    products
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <span className="text-xs text-muted-foreground mb-1 block">
                        Print template
                      </span>
                      <Select
                        value={templateId}
                        onValueChange={(v) => setTemplateId(v as PrintTemplateId)}
                      >
                        <SelectTrigger aria-label="Print layout">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {compatibleTemplates.map((t) => (
                            <SelectItem key={t.id} value={t.id}>
                              {t.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground mt-1">{template.description}</p>
                      {!templateCompatible && (
                        <p className="text-xs text-warning mt-1">
                          Template variant mismatch — select a compatible template for this
                          collection type.
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2 items-end">
                      <Button variant="outline" size="sm" onClick={handleWhatsAppPreview}>
                        <MessageCircle className="h-4 w-4 mr-1" />
                        WhatsApp preview
                      </Button>
                      <Button
                        size="sm"
                        onClick={handleExportPdf}
                        disabled={
                          exporting ||
                          !productCards.length ||
                          !printValidation?.ok ||
                          !templateCompatible
                        }
                      >
                        {exporting ? (
                          <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                        ) : (
                          <Download className="h-4 w-4 mr-1" />
                        )}
                        Export print PDF
                      </Button>
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <Select
                      value={addProductId}
                      onValueChange={setAddProductId}
                      disabled={!collectionsAvailable || !activeId || itemsLoadedFor !== activeId}
                    >
                      <SelectTrigger aria-label="Product to add" className="flex-1">
                        <SelectValue placeholder="Add a product…" />
                      </SelectTrigger>
                      <SelectContent>
                        {availableProducts.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {productDisplayName(p)}
                            {p.sku ? ` (${p.sku})` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      aria-label="Add product"
                      onClick={handleAddProduct}
                      disabled={!collectionsAvailable || !canAddSelectedProduct}
                    >
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>

              {printValidation && (
                <Card
                  className={
                    printValidation.ok === true ? "border-success/30" : "border-warning/40"
                  }
                >
                  <CardHeader className="pb-2">
                    <CardTitle as="h2" className="text-base flex items-center gap-2">
                      <FileText className="h-4 w-4" />
                      Print validation
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-sm space-y-1">
                    {printValidation.issues.map((issue) => (
                      <p key={issue} className="text-destructive">
                        {issue}
                      </p>
                    ))}
                    {printValidation.warnings.map((w) => (
                      <p key={w} className="text-warning">
                        {w}
                      </p>
                    ))}
                    {printValidation.ok && !printValidation.warnings.length && (
                      <p className="text-success">Ready for production PDF export.</p>
                    )}
                  </CardContent>
                </Card>
              )}

              <Tabs defaultValue="products">
                <TabsList>
                  <TabsTrigger value="products">Products ({productCards.length})</TabsTrigger>
                  <TabsTrigger value="preview">Composition preview</TabsTrigger>
                  {whatsappText && <TabsTrigger value="whatsapp">WhatsApp</TabsTrigger>}
                </TabsList>

                <TabsContent value="products" className="space-y-3 mt-4">
                  {productCards.length === 0 && (
                    <p className="text-sm text-muted-foreground">
                      Add published products from the master list. Products reference Core truth —
                      no duplicate data.
                    </p>
                  )}
                  {items
                    .slice()
                    .sort((a, b) => a.sort_order - b.sort_order)
                    .map((item) => {
                      const card = productCards.find((c) => c.productId === item.product_id);
                      const product = products.find((p) => p.id === item.product_id);
                      const hero = product
                        ? resolveProductCardHeroUrl(
                            product,
                            authorityBundle?.mediaByProduct[item.product_id],
                          )
                        : null;
                      return (
                        <Card key={item.id}>
                          <CardContent className="p-4 flex gap-4">
                            <div className="w-16 h-16 rounded border bg-muted shrink-0 overflow-hidden">
                              {hero ? (
                                <MediaPreviewImage
                                  url={hero}
                                  alt=""
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-xs text-muted-foreground">
                                  No image
                                </div>
                              )}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <h3 className="font-medium">{card?.name ?? "Unknown"}</h3>
                                  <p className="text-xs text-muted-foreground">
                                    {card?.sku} · {card?.category}
                                  </p>
                                </div>
                                <div className="flex gap-1">
                                  <Button
                                    aria-label="Move up"
                                    variant="ghost"
                                    size="icon"
                                    disabled={!collectionsAvailable}
                                    onClick={() => moveProduct(item.product_id, -1)}
                                  >
                                    <ArrowUp className="h-4 w-4" />
                                  </Button>
                                  <Button
                                    aria-label="Move down"
                                    variant="ghost"
                                    size="icon"
                                    disabled={!collectionsAvailable}
                                    onClick={() => moveProduct(item.product_id, 1)}
                                  >
                                    <ArrowDown className="h-4 w-4" />
                                  </Button>
                                  <Button
                                    aria-label="Remove from collection"
                                    variant="ghost"
                                    size="icon"
                                    disabled={!collectionsAvailable}
                                    onClick={() => handleRemove(item.product_id)}
                                  >
                                    <Trash2 className="h-4 w-4 text-destructive" />
                                  </Button>
                                </div>
                              </div>
                              <div className="mt-2 flex flex-wrap gap-2 items-center">
                                <Select
                                  value={item.price_visibility}
                                  disabled={!collectionsAvailable}
                                  onValueChange={(v) =>
                                    handlePriceVisibility(
                                      item.product_id,
                                      v as CatalogueCollectionItemRow["price_visibility"],
                                    )
                                  }
                                >
                                  <SelectTrigger
                                    aria-label="Price visibility"
                                    className="w-36 h-8 text-xs"
                                  >
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="visible">Price visible</SelectItem>
                                    <SelectItem value="hidden">No price</SelectItem>
                                    <SelectItem value="inquiry">Price on inquiry</SelectItem>
                                  </SelectContent>
                                </Select>
                                {card && !card.publishable && (
                                  <Badge variant="outline" className="text-warning text-xs">
                                    {card.blockers[0] ?? "Not publishable"}
                                  </Badge>
                                )}
                                <Link
                                  to={`/products/${item.product_id}`}
                                  className="text-xs text-accent-text hover:underline"
                                >
                                  Edit product truth
                                </Link>
                              </div>
                            </div>
                          </CardContent>
                        </Card>
                      );
                    })}
                </TabsContent>

                <TabsContent value="preview" className="mt-4">
                  {composition && (
                    <Card>
                      <CardHeader>
                        <CardTitle as="h2" className="text-base">
                          Section outline
                        </CardTitle>
                        <CardDescription>
                          {composition.sections.length} sections · {composition.productCount}{" "}
                          products · template {template.label}
                        </CardDescription>
                      </CardHeader>
                      <CardContent className="space-y-2 text-sm">
                        {composition.sections.map((s) => (
                          <div
                            key={`${s.kind}-${s.pageNumber ?? 0}-${s.title ?? s.category ?? ""}`}
                            className="flex justify-between border-b py-1"
                          >
                            <span>
                              <Badge variant="outline" className="mr-2 text-xs">
                                {s.kind}
                              </Badge>
                              {s.title ??
                                s.category ??
                                (s.products?.length ? `${s.products.length} products` : "")}
                            </span>
                            <span className="text-muted-foreground">p.{s.pageNumber}</span>
                          </div>
                        ))}
                      </CardContent>
                    </Card>
                  )}
                </TabsContent>

                {whatsappText && (
                  <TabsContent value="whatsapp" className="mt-4">
                    <Textarea
                      aria-label="WhatsApp message text"
                      readOnly
                      rows={12}
                      value={whatsappText}
                      className="font-mono text-sm"
                    />
                  </TabsContent>
                )}
              </Tabs>
            </>
          )}
        </div>
      </div>
    </>
  );
}
