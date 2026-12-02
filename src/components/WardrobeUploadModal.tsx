import React, { useState } from 'react';
import { Check, Loader2, Sparkles, Trash2, Upload, X } from 'lucide-react';
import type {
  DetectedWardrobeCandidate,
  FormalityLevel,
  GarmentPattern,
  GarmentStyle,
  SeasonType,
  WardrobeCategory,
  WardrobeItem,
  WardrobeSubCategory,
} from '../types.ts';
import { CATEGORY_LABELS, SEASONS, SUBCATEGORIES_BY_CATEGORY } from '../types.ts';
import { expectJson } from '../utils/api.ts';
import { cropImageByNormalizedBox, fileToOptimizedDataUrl } from '../utils/imageCrop.ts';
import { auth } from '../firebase.ts';

interface WardrobeUploadModalProps {
  open: boolean;
  authToken: string | null;
  canRunAiExtract?: boolean;
  quotaExceededMessage?: string;
  onAfterExtract?: () => Promise<void>;
  onClose: () => void;
  onSaveBatch: (items: Partial<WardrobeItem>[]) => Promise<void>;
  onSaveSingle: (item: Omit<WardrobeItem, 'id' | 'userId' | 'wearCount' | 'createdAt'>) => Promise<void>;
}

const SHOWCASE_ASSET_URL = '/assets/aistudio/Warm_Modern_Wardrobe_Display_f3f98471.png';

export const WardrobeUploadModal: React.FC<WardrobeUploadModalProps> = ({
  open,
  authToken,
  canRunAiExtract = true,
  quotaExceededMessage,
  onAfterExtract,
  onClose,
  onSaveBatch,
  onSaveSingle,
}) => {
  const [tab, setTab] = useState<'ai-extract' | 'manual'>('ai-extract');
  const [sourcePreview, setSourcePreview] = useState<string>('');
  const [extracting, setExtracting] = useState(false);
  const [candidates, setCandidates] = useState<DetectedWardrobeCandidate[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Manual form state
  const [name, setName] = useState('');
  const [category, setCategory] = useState<WardrobeCategory>('upper');
  const [subCategory, setSubCategory] = useState<WardrobeSubCategory>('Oxford Shirt');
  const [colorName, setColorName] = useState('Olive Green');
  const [colorHex, setColorHex] = useState('#52734D');
  const [pattern, setPattern] = useState<GarmentPattern>('Solid');
  const [fabric, setFabric] = useState('Cotton Linen');
  const [style, setStyle] = useState<GarmentStyle>('Smart Casual');
  const [formality, setFormality] = useState<FormalityLevel>('Smart Casual');
  const [seasons, setSeasons] = useState<SeasonType[]>(['Spring', 'Autumn']);

  React.useEffect(() => {
    if (open) {
      setError(null);
    }
  }, [open]);

  if (!open) return null;

  const runExtraction = async (payload: { imageDataUrl?: string; useShowcaseAsset?: boolean }, previewUrl: string) => {
    if (!canRunAiExtract) {
      setError(quotaExceededMessage || 'Daily AI usage limit reached for your plan.');
      return;
    }
    setError(null);
    setExtracting(true);
    setSourcePreview(previewUrl);
    setCandidates([]);

    try {
      const freshToken = (await auth.currentUser?.getIdToken()) ?? authToken;
      const res = await fetch('/api/wardrobe/extract-image', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(freshToken ? { 'X-Firebase-Auth': freshToken } : {}),
        },
        body: JSON.stringify(payload),
      });
      const data = await expectJson<{ items?: DetectedWardrobeCandidate[] }>(
        res,
        'Could not extract items from image.'
      );

      const rawItems = data.items || [];
      const fallbackThumb = await cropImageByNormalizedBox(previewUrl, [0, 0, 1000, 1000]);
      const withCrops = await Promise.all(
        rawItems.map(async (item) => {
          const cropped = await cropImageByNormalizedBox(previewUrl, item.boundingBox);
          return { ...item, croppedImageUrl: cropped || fallbackThumb || undefined };
        })
      );

      setCandidates(withCrops);
      setSelectedIds(new Set(withCrops.map((c) => c.tempId)));
      if (onAfterExtract) {
        await onAfterExtract();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Extraction failed.');
    } finally {
      setExtracting(false);
    }
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await fileToOptimizedDataUrl(file);
      await runExtraction({ imageDataUrl: dataUrl }, dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load image.');
    }
  };

  const handleExtractShowcase = async () => {
    await runExtraction({ useShowcaseAsset: true }, SHOWCASE_ASSET_URL);
  };

  const updateCandidate = (tempId: string, patch: Partial<DetectedWardrobeCandidate>) => {
    setCandidates((prev) => prev.map((c) => (c.tempId === tempId ? { ...c, ...patch } : c)));
  };

  const toggleSelect = (tempId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(tempId)) next.delete(tempId);
      else next.add(tempId);
      return next;
    });
  };

  const handleImportSelected = async () => {
    const chosen = candidates.filter((c) => selectedIds.has(c.tempId));
    if (chosen.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      await onSaveBatch(
        chosen.map((c) => ({
          name: c.name,
          category: c.category,
          subCategory: c.subCategory,
          colorName: c.colorName,
          colorHex: c.colorHex,
          secondaryColor: c.secondaryColor,
          pattern: c.pattern,
          fabric: c.fabric,
          style: c.style,
          formality: c.formality,
          formalityScore: c.formalityScore,
          versatilityScore: c.versatilityScore,
          occasions: c.occasions,
          seasons: c.seasons,
          matchingColours: c.matchingColours,
          matchingNotes: c.matchingNotes,
          imageUrl: c.croppedImageUrl,
        }))
      );
      setCandidates([]);
      setSourcePreview('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import items.');
    } finally {
      setSaving(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Please enter a garment name.');
      return;
    }
    const cleanHex = /^#[0-9A-Fa-f]{6}$/.test(colorHex.trim())
      ? colorHex.trim().toUpperCase()
      : '#52734D';
    setSaving(true);
    setError(null);
    try {
      await onSaveSingle({
        name: name.trim(),
        category,
        subCategory,
        colorName: colorName.trim() || 'Neutral',
        colorHex: cleanHex,
        pattern,
        fabric: fabric.trim() || 'Cotton',
        style,
        formality,
        formalityScore: formality === 'Formal' ? 9 : formality === 'Business' ? 8 : 6,
        versatilityScore: 8,
        occasions: ['Office', 'Casual'],
        seasons,
        matchingColours: ['Cream', 'Deep Navy'],
        inLaundry: false,
      });
      setName('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save item.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg w-full max-w-4xl max-h-[92vh] overflow-y-auto">
        <div className="sticky top-0 z-10 bg-white dark:bg-[#1A1815] border-b border-[#E6DFD3] dark:border-[#2C2721] px-6 py-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-medium text-[#9B6B1E] dark:text-[#C5A059]">
              AI Computer Vision Wardrobe Extraction
            </p>
            <h2 className="font-display text-2xl font-semibold text-[#1C1917] dark:text-[#F5F0E8]">
              Digitize Your Closet or Garments
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#6B635B] hover:text-[#1C1917] dark:hover:text-white"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          <div className="flex items-center gap-1 p-1 bg-[#F3EFE6] dark:bg-[#24201B] rounded-md w-fit">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setTab('ai-extract');
              }}
              className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors ${
                tab === 'ai-extract'
                  ? 'bg-white dark:bg-[#1A1815] text-[#1C1917] dark:text-[#F5F0E8] shadow-xs'
                  : 'text-[#6B635B] dark:text-[#A89F91]'
              }`}
            >
              AI Multi-Item Photo Extraction
            </button>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setTab('manual');
              }}
              className={`px-3.5 py-1.5 text-xs font-medium rounded transition-colors ${
                tab === 'manual'
                  ? 'bg-white dark:bg-[#1A1815] text-[#1C1917] dark:text-[#F5F0E8] shadow-xs'
                  : 'text-[#6B635B] dark:text-[#A89F91]'
              }`}
            >
              Manual Entry
            </button>
          </div>

          {error && (
            <div className="p-3 text-xs bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 rounded">
              {error}
            </div>
          )}

          {tab === 'ai-extract' ? (
            <div className="space-y-6">
              <div className="border border-dashed border-[#D6CEC0] dark:border-[#3A332B] bg-[#FAF7F2] dark:bg-[#12100E] rounded-lg p-6">
                <div className="flex flex-col md:flex-row items-center gap-6">
                  <div className="flex-1 space-y-2">
                    <h3 className="text-sm font-semibold text-[#1C1917] dark:text-[#F5F0E8]">
                      Upload Full Wardrobe or Individual Item Photo
                    </h3>
                    <p className="text-xs text-[#6B635B] dark:text-[#A89F91] leading-relaxed">
                      AstroColour Vision analyzes every visible hanging shirt, folded trouser, shoe pair, and accessory separately, generating an individual cutout and full 16-attribute breakdown for each item.
                    </p>
                    <div className="flex flex-wrap items-center gap-3 pt-2">
                      <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#1C1917] dark:bg-[#C5A059] text-[#FAF7F2] dark:text-[#12100E] rounded-md cursor-pointer hover:opacity-90">
                        <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Upload Wardrobe Photo</span>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleFilesSelected}
                          className="sr-only"
                        />
                      </label>

                      <button
                        type="button"
                        disabled={extracting}
                        onClick={handleExtractShowcase}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium border border-[#E6DFD3] dark:border-[#3A332B] text-[#1C1917] dark:text-[#F5F0E8] rounded-md hover:border-[#C5A059]"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[#C5A059]" aria-hidden="true" />
                        <span>Extract From Showcase Closet</span>
                      </button>
                    </div>
                  </div>

                  {sourcePreview && (
                    <img
                      src={sourcePreview}
                      alt="Uploaded wardrobe source"
                      className="w-full md:w-56 h-36 object-cover rounded border border-[#E6DFD3] dark:border-[#2C2721]"
                    />
                  )}
                </div>
              </div>

              {extracting && (
                <div className="p-8 text-center space-y-2 border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg">
                  <Loader2 className="w-6 h-6 animate-spin mx-auto text-[#C5A059]" aria-hidden="true" />
                  <p className="text-sm font-medium text-[#1C1917] dark:text-[#F5F0E8]">
                    Detecting &amp; extracting individual garments...
                  </p>
                  <p className="text-xs text-[#6B635B] dark:text-[#A89F91]">
                    Identifying categories, hex colours, fabrics, patterns, and cropping individual cutouts.
                  </p>
                </div>
              )}

              {candidates.length > 0 && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-[#1C1917] dark:text-[#F5F0E8] tabular-nums">
                      {candidates.length} Individual Items Detected ({selectedIds.size} selected)
                    </h3>
                    <button
                      type="button"
                      disabled={saving || selectedIds.size === 0}
                      onClick={handleImportSelected}
                      className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#1C1917] dark:bg-[#C5A059] text-[#FAF7F2] dark:text-[#12100E] rounded-md disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {saving ? 'Saving...' : `Add ${selectedIds.size} Items to Wardrobe`}
                      </span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {candidates.map((cand) => {
                      const checked = selectedIds.has(cand.tempId);
                      return (
                        <div
                          key={cand.tempId}
                          className={`p-4 border rounded-lg flex gap-4 transition-colors ${
                            checked
                              ? 'border-[#C5A059] bg-[#FAF7F2]/70 dark:bg-[#12100E]'
                              : 'border-[#E6DFD3] dark:border-[#2C2721] opacity-60'
                          }`}
                        >
                          <div className="w-24 h-28 rounded overflow-hidden border border-[#E6DFD3] dark:border-[#2C2721] shrink-0 bg-[#F3EFE6]">
                            {cand.croppedImageUrl && (
                              <img
                                src={cand.croppedImageUrl}
                                alt={cand.name}
                                className="w-full h-full object-cover"
                              />
                            )}
                          </div>

                          <div className="flex-1 min-w-0 space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <input
                                type="text"
                                value={cand.name}
                                onChange={(e) => updateCandidate(cand.tempId, { name: e.target.value })}
                                className="w-full text-sm font-semibold bg-transparent border-b border-transparent focus:border-[#C5A059] focus:outline-none text-[#1C1917] dark:text-[#F5F0E8]"
                              />
                              <button
                                type="button"
                                onClick={() => toggleSelect(cand.tempId)}
                                className="text-xs text-[#6B635B] hover:text-red-700 shrink-0"
                                title={checked ? 'Exclude item' : 'Include item'}
                              >
                                {checked ? <Trash2 className="w-4 h-4" /> : 'Include'}
                              </button>
                            </div>

                            <div className="grid grid-cols-2 gap-2 text-xs">
                              <select
                                value={cand.category}
                                onChange={(e) => {
                                  const cat = e.target.value as WardrobeCategory;
                                  updateCandidate(cand.tempId, {
                                    category: cat,
                                    subCategory: SUBCATEGORIES_BY_CATEGORY[cat][0],
                                  });
                                }}
                                className="px-2 py-1 bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded"
                              >
                                {(Object.keys(CATEGORY_LABELS) as WardrobeCategory[]).map((c) => (
                                  <option key={c} value={c}>
                                    {CATEGORY_LABELS[c]}
                                  </option>
                                ))}
                              </select>

                              <select
                                value={cand.subCategory}
                                onChange={(e) =>
                                  updateCandidate(cand.tempId, {
                                    subCategory: e.target.value as WardrobeSubCategory,
                                  })
                                }
                                className="px-2 py-1 bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded"
                              >
                                {SUBCATEGORIES_BY_CATEGORY[cand.category].map((sub) => (
                                  <option key={sub} value={sub}>
                                    {sub}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#6B635B] dark:text-[#A89F91] tabular-nums">
                              <span
                                className="w-3 h-3 rounded-full border border-black/20"
                                style={{ backgroundColor: cand.colorHex }}
                              />
                              <span>{cand.colorName} ({cand.colorHex})</span>
                              <span>·</span>
                              <span>{cand.pattern}</span>
                              <span>·</span>
                              <span>{cand.fabric}</span>
                              <span>·</span>
                              <span>Formality {cand.formalityScore}/10</span>
                              <span>·</span>
                              <span>{cand.confidence}% confidence</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleManualSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#575049] dark:text-[#C8BFB0] mb-1">
                    Item Name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Olive Linen Overshirt"
                    className="w-full px-3 py-2 text-sm bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#575049] dark:text-[#C8BFB0] mb-1">
                    Fabric / Material
                  </label>
                  <input
                    type="text"
                    value={fabric}
                    onChange={(e) => setFabric(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#575049] dark:text-[#C8BFB0] mb-1">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => {
                      const cat = e.target.value as WardrobeCategory;
                      setCategory(cat);
                      setSubCategory(SUBCATEGORIES_BY_CATEGORY[cat][0]);
                    }}
                    className="w-full px-2.5 py-2 text-xs bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
                  >
                    {(Object.keys(CATEGORY_LABELS) as WardrobeCategory[]).map((c) => (
                      <option key={c} value={c}>
                        {CATEGORY_LABELS[c]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#575049] dark:text-[#C8BFB0] mb-1">
                    Type
                  </label>
                  <select
                    value={subCategory}
                    onChange={(e) => setSubCategory(e.target.value as WardrobeSubCategory)}
                    className="w-full px-2.5 py-2 text-xs bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
                  >
                    {SUBCATEGORIES_BY_CATEGORY[category].map((sub) => (
                      <option key={sub} value={sub}>
                        {sub}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#575049] dark:text-[#C8BFB0] mb-1">
                    Pattern
                  </label>
                  <select
                    value={pattern}
                    onChange={(e) => setPattern(e.target.value as GarmentPattern)}
                    className="w-full px-2.5 py-2 text-xs bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
                  >
                    {(['Solid', 'Striped', 'Checked', 'Printed', 'Textured'] as GarmentPattern[]).map(
                      (p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      )
                    )}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#575049] dark:text-[#C8BFB0] mb-1">
                    Style
                  </label>
                  <select
                    value={style}
                    onChange={(e) => {
                      const st = e.target.value as GarmentStyle;
                      setStyle(st);
                      if (st === 'Formal' || st === 'Casual' || st === 'Smart Casual' || st === 'Athletic') {
                        setFormality(st);
                      }
                    }}
                    className="w-full px-2.5 py-2 text-xs bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
                  >
                    {(['Formal', 'Casual', 'Smart Casual', 'Ethnic', 'Streetwear', 'Athletic'] as GarmentStyle[]).map(
                      (s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#575049] dark:text-[#C8BFB0] mb-1">
                    Colour Name
                  </label>
                  <input
                    type="text"
                    value={colorName}
                    onChange={(e) => setColorName(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#575049] dark:text-[#C8BFB0] mb-1">
                    Colour Hex
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={/^#[0-9A-Fa-f]{6}$/.test(colorHex) ? colorHex : '#52734D'}
                      onChange={(e) => setColorHex(e.target.value.toUpperCase())}
                      className="w-10 h-9 p-0.5 rounded border border-[#E6DFD3]"
                    />
                    <input
                      type="text"
                      value={colorHex}
                      onChange={(e) => setColorHex(e.target.value.toUpperCase())}
                      className="flex-1 px-3 py-2 text-sm font-mono bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
                    />
                  </div>
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-[#575049] dark:text-[#C8BFB0] mb-1.5">
                  Seasons
                </span>
                <div className="flex flex-wrap gap-2">
                  {SEASONS.map((s) => {
                    const active = seasons.includes(s);
                    return (
                      <button
                        key={s}
                        type="button"
                        onClick={() =>
                          setSeasons((prev) =>
                            prev.includes(s)
                              ? prev.length > 1
                                ? prev.filter((x) => x !== s)
                                : prev
                              : [...prev, s]
                          )
                        }
                        className={`px-3 py-1 text-xs rounded border ${
                          active
                            ? 'bg-[#1C1917] dark:bg-[#C5A059] text-white dark:text-[#12100E] border-transparent'
                            : 'border-[#E6DFD3] dark:border-[#2C2721] text-[#6B635B]'
                        }`}
                      >
                        {s}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-3 border-t border-[#E6DFD3] dark:border-[#2C2721] flex justify-end gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-[#6B635B]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-xs font-semibold bg-[#1C1917] dark:bg-[#C5A059] text-white dark:text-[#12100E] rounded-md"
                >
                  {saving ? 'Saving...' : 'Add to Wardrobe'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
