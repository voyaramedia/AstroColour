import React, { useMemo, useState } from 'react';
import { Edit3, Loader2, Search, Sparkles, Trash2, Upload, X } from 'lucide-react';
import type {
  FormalityLevel,
  GarmentPattern,
  GarmentStyle,
  WardrobeCategory,
  WardrobeItem,
  WardrobeSubCategory,
} from '../types.ts';
import { CATEGORY_LABELS, SEASONS, SUBCATEGORIES_BY_CATEGORY } from '../types.ts';
import { expectJson } from '../utils/api.ts';
import { GarmentMedia } from './GarmentMedia.tsx';
import { auth } from '../firebase.ts';

interface WardrobeManagerProps {
  wardrobe: WardrobeItem[];
  authToken: string | null;
  isAuthenticated: boolean;
  onOpenUpload: () => void;
  onOpenAuth: () => void;
  onUpdateItem: (id: string, patch: Partial<WardrobeItem>) => Promise<void>;
  onDeleteItem: (id: string) => Promise<void>;
}

type FilterChip =
  | 'all'
  | 'shirts'
  | 'tshirts'
  | 'trousers'
  | 'jeans'
  | 'jackets'
  | 'blazers'
  | 'footwear'
  | 'accessories';

const CATEGORY_TABS: { id: FilterChip; label: string }[] = [
  { id: 'all', label: 'All Clothing' },
  { id: 'shirts', label: 'Shirts' },
  { id: 'tshirts', label: 'T-Shirts' },
  { id: 'trousers', label: 'Trousers' },
  { id: 'jeans', label: 'Jeans' },
  { id: 'jackets', label: 'Jackets' },
  { id: 'blazers', label: 'Blazers' },
  { id: 'footwear', label: 'Shoes' },
  { id: 'accessories', label: 'Accessories' },
];

export const WardrobeManager: React.FC<WardrobeManagerProps> = ({
  wardrobe,
  authToken,
  isAuthenticated,
  onOpenUpload,
  onOpenAuth,
  onUpdateItem,
  onDeleteItem,
}) => {
  const [chip, setChip] = useState<FilterChip>('all');
  const [seasonFilter, setSeasonFilter] = useState<string>('all');
  const [patternFilter, setPatternFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'recent' | 'most_used' | 'never_worn'>('recent');
  const [textFilter, setTextFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [aiMatchedIds, setAiMatchedIds] = useState<string[] | null>(null);
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [searchingAi, setSearchingAi] = useState(false);
  const [wardrobeError, setWardrobeError] = useState<string | null>(null);
  const [editingItem, setEditingItem] = useState<WardrobeItem | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const tq = textFilter.trim().toLowerCase();
    const textTokens = tq ? tq.split(/\s+/).filter(Boolean) : [];
    const aiSet = aiMatchedIds ? new Set(aiMatchedIds) : null;

    const list = wardrobe.filter((item) => {
      if (aiSet) {
        if (!aiSet.has(item.id)) return false;
      } else {
        if (chip === 'shirts' && !item.subCategory.includes('Shirt') && item.subCategory !== 'Kurta') return false;
        if (chip === 'tshirts' && !item.subCategory.includes('T-Shirt')) return false;
        if (chip === 'trousers' && !['Formal Trousers', 'Chinos', 'Casual Trousers', 'Cargo Pants', 'Joggers'].includes(item.subCategory)) return false;
        if (chip === 'jeans' && item.subCategory !== 'Jeans') return false;
        if (chip === 'jackets' && item.subCategory !== 'Jacket') return false;
        if (chip === 'blazers' && item.subCategory !== 'Blazer') return false;
        if (chip === 'footwear' && item.category !== 'footwear') return false;
        if (chip === 'accessories' && item.category !== 'accessories') return false;

        if (seasonFilter !== 'all' && !item.seasons.includes(seasonFilter as never)) return false;
        if (patternFilter !== 'all' && item.pattern !== patternFilter) return false;

        if (q) {
          const hay = `${item.name} ${item.subCategory} ${item.colorName} ${item.fabric} ${item.style} ${item.occasions.join(' ')} ${item.matchingColours.join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
      }

      if (textTokens.length > 0) {
        const searchableTags = [
          item.name,
          item.category,
          CATEGORY_LABELS[item.category],
          item.subCategory,
          item.colorName,
          item.secondaryColor || '',
          item.colorHex,
          ...item.matchingColours,
        ]
          .join(' ')
          .toLowerCase();
        if (!textTokens.every((token) => searchableTags.includes(token))) {
          return false;
        }
      }

      return true;
    });

    if (sortBy === 'most_used') {
      return [...list].sort((a, b) => b.wearCount - a.wearCount);
    }
    if (sortBy === 'never_worn') {
      return list.filter((i) => i.wearCount === 0);
    }
    return list;
  }, [wardrobe, chip, seasonFilter, patternFilter, sortBy, textFilter, searchQuery, aiMatchedIds]);

  const handleAiSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) {
      setAiMatchedIds(null);
      setAiSummary(null);
      return;
    }
    if (!isAuthenticated) {
      onOpenAuth();
      return;
    }
    setSearchingAi(true);
    setWardrobeError(null);
    try {
      const freshToken = (await auth.currentUser?.getIdToken()) ?? authToken;
      const res = await fetch('/api/wardrobe/ai-search', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(freshToken ? { 'X-Firebase-Auth': freshToken } : {}),
        },
        body: JSON.stringify({ query: searchQuery.trim(), wardrobe }),
      });
      const data = await expectJson<{ matchedIds?: string[]; summary?: string }>(
        res,
        'AI wardrobe search failed.'
      );
      setAiMatchedIds(data.matchedIds || []);
      setAiSummary(data.summary || null);
    } catch (err) {
      setWardrobeError(err instanceof Error ? err.message : 'AI wardrobe search failed.');
    } finally {
      setSearchingAi(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Warm Wood Closet Header Banner */}
      <section className="relative rounded-lg overflow-hidden border border-[#E6DFD3] dark:border-[#2C2721] bg-[#2D2118] text-[#FAF7F2]">
        <img
          src="/assets/aistudio/Warm_Modern_Wardrobe_Display_f3f98471.png"
          alt="Digital Wardrobe Showcase"
          className="w-full h-44 object-cover opacity-45"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#1A120C]/90 via-[#1A120C]/70 to-transparent p-6 lg:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-[#D4AF37] tabular-nums">
              {wardrobe.filter((w) => !w.inLaundry).length} of {wardrobe.length} garments ready
            </p>
            <h1 className="font-display text-3xl lg:text-4xl font-semibold text-white">
              Digital Wardrobe Studio
            </h1>
            <p className="text-xs text-[#E6DFD3]/85 max-w-lg">
              Upload individual items or full closet photos—every garment is catalogued with colour hex, pattern, fabric, and compatibility scores.
            </p>
          </div>
          <button
            type="button"
            onClick={isAuthenticated ? onOpenUpload : onOpenAuth}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#C5A059] text-[#12100E] rounded-md hover:opacity-95 shrink-0 self-start sm:self-auto"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add / Extract From Photo</span>
          </button>
        </div>
      </section>

      {/* Category Switcher */}
      <div className="flex items-center gap-1 p-1 bg-[#F3EFE6] dark:bg-[#24201B] rounded-md overflow-x-auto">
        {CATEGORY_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setChip(t.id);
              setAiMatchedIds(null);
              setAiSummary(null);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
              chip === t.id && !aiMatchedIds
                ? 'bg-white dark:bg-[#1A1815] text-[#1C1917] dark:text-[#F5F0E8] shadow-xs'
                : 'text-[#6B635B] dark:text-[#A89F91]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Text Filter + AI Search + Attribute Filters */}
      <div className="space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search
              className="w-3.5 h-3.5 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="text"
              value={textFilter}
              onChange={(e) => setTextFilter(e.target.value)}
              placeholder="Filter items by name, category, or colour tags (e.g. olive, Oxford, footwear)..."
              aria-label="Filter displayed wardrobe items by name, category, or colour tags"
              className="w-full pl-8 pr-8 py-2 text-xs bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
            />
            {textFilter && (
              <button
                type="button"
                onClick={() => setTextFilter('')}
                aria-label="Clear text filter"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#78716C] hover:text-[#1C1917] dark:hover:text-white"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            <select
              value={seasonFilter}
              onChange={(e) => setSeasonFilter(e.target.value)}
              aria-label="Filter by season"
              className="px-3 py-2 bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
            >
              <option value="all">All Seasons</option>
              {SEASONS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <select
              value={patternFilter}
              onChange={(e) => setPatternFilter(e.target.value)}
              aria-label="Filter by pattern"
              className="px-3 py-2 bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
            >
              <option value="all">All Patterns</option>
              {(['Solid', 'Striped', 'Checked', 'Printed', 'Textured'] as GarmentPattern[]).map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              aria-label="Sort wardrobe"
              className="px-3 py-2 bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
            >
              <option value="recent">Recently Added</option>
              <option value="most_used">Most Used</option>
              <option value="never_worn">Never Worn</option>
            </select>
          </div>
        </div>

        <form onSubmit={handleAiSearch} className="flex items-center gap-2">
          <div className="relative flex-1">
            <Sparkles
              className="w-3.5 h-3.5 text-[#9B6B1E] dark:text-[#C5A059] absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (!e.target.value) {
                  setAiMatchedIds(null);
                  setAiSummary(null);
                }
              }}
              placeholder='Try AI search: "Show clothes matching olive green" or "office shirts"'
              aria-label="AI wardrobe search query"
              className="w-full pl-8 pr-3 py-2 text-xs bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-md"
            />
          </div>
          <button
            type="submit"
            disabled={searchingAi}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#1C1917] dark:bg-[#C5A059] text-white dark:text-[#12100E] rounded-md shrink-0 whitespace-nowrap"
          >
            {searchingAi ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>AI Search</span>
          </button>
        </form>
      </div>

      {wardrobeError && (
        <div className="p-3 text-xs bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 rounded">
          {wardrobeError}
        </div>
      )}

      {aiSummary && (
        <div className="flex items-center justify-between p-3 bg-white dark:bg-[#1A1815] border border-[#C5A059] rounded-md text-xs">
          <span>{aiSummary}</span>
          <button
            type="button"
            onClick={() => {
              setAiMatchedIds(null);
              setAiSummary(null);
              setSearchQuery('');
            }}
            className="underline underline-offset-4"
          >
            Clear AI Filter
          </button>
        </div>
      )}

      {/* Wardrobe Cards */}
      {wardrobe.length === 0 ? (
        <div className="bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg p-12 text-center space-y-4">
          <h2 className="font-display text-2xl font-semibold">Your digital wardrobe is empty</h2>
          <p className="text-xs text-[#6B635B] dark:text-[#A89F91] max-w-md mx-auto leading-relaxed">
            Upload a closet or garment photo or add items manually. Outfit recommendations strictly use only the clothes you upload here.
          </p>
          <button
            type="button"
            onClick={isAuthenticated ? onOpenUpload : onOpenAuth}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold bg-[#1C1917] dark:bg-[#C5A059] text-[#FAF7F2] dark:text-[#12100E] rounded-md hover:opacity-90"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Upload / Add Your First Garment</span>
          </button>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg p-12 text-center space-y-3">
          <h2 className="font-display text-2xl font-semibold">No items match these filters</h2>
          <p className="text-xs text-[#6B635B] dark:text-[#A89F91]">
            Try clearing your search filter or upload new garments into your closet.
          </p>
          {(textFilter || searchQuery || chip !== 'all' || seasonFilter !== 'all' || patternFilter !== 'all' || aiMatchedIds) && (
            <button
              type="button"
              onClick={() => {
                setTextFilter('');
                setSearchQuery('');
                setChip('all');
                setSeasonFilter('all');
                setPatternFilter('all');
                setAiMatchedIds(null);
                setAiSummary(null);
              }}
              className="px-4 py-2 text-xs font-medium border border-[#E6DFD3] dark:border-[#3A332B] rounded-md hover:border-[#C5A059]"
            >
              Reset All Filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {filteredItems.map((item) => (
            <article
              key={item.id}
              className={`bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg overflow-hidden flex flex-col ${
                item.inLaundry ? 'opacity-65' : ''
              }`}
            >
              <div className="aspect-[3/4] relative border-b border-[#E6DFD3] dark:border-[#2C2721]">
                <GarmentMedia item={item} className="w-full h-full" />
                {item.inLaundry && (
                  <div className="absolute inset-x-0 bottom-0 bg-[#1C1917]/90 text-[#FAF7F2] px-3 py-1.5 text-[11px] font-medium text-center">
                    In Laundry
                  </div>
                )}
              </div>

              <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-[#78716C] dark:text-[#A89F91]">
                    <span>
                      {CATEGORY_LABELS[item.category]} / {item.subCategory}
                    </span>
                    <span className="font-mono tabular-nums">{item.wearCount} worn</span>
                  </div>
                  <h3 className="text-sm font-semibold leading-snug">{item.name}</h3>
                  <div className="flex items-center gap-2 text-xs text-[#6B635B] dark:text-[#A89F91]">
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
                      style={{ backgroundColor: item.colorHex }}
                    />
                    <span className="truncate">{item.colorName}</span>
                    <span>·</span>
                    <span className="truncate">{item.fabric}</span>
                  </div>
                  <p className="text-[11px] text-[#78716C] dark:text-[#A89F91] tabular-nums">
                    {item.pattern} · Formality {item.formalityScore}/10 · Versatility {item.versatilityScore}/10
                  </p>
                </div>

                {isAuthenticated && (
                  <div className="pt-3 border-t border-[#E6DFD3] dark:border-[#2C2721] flex items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => onUpdateItem(item.id, { inLaundry: !item.inLaundry })}
                      className="text-[#6B635B] dark:text-[#A89F91] hover:text-[#1C1917] dark:hover:text-white underline underline-offset-4"
                    >
                      {item.inLaundry ? 'Mark Ready' : 'Laundry'}
                    </button>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingItem(item)}
                        className="p-1 text-[#6B635B] hover:text-[#1C1917] dark:hover:text-white"
                        aria-label={`Edit ${item.name}`}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>

                      {confirmDeleteId === item.id ? (
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteItem(item.id);
                            setConfirmDeleteId(null);
                          }}
                          className="text-red-700 font-semibold"
                        >
                          Confirm
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(item.id)}
                          className="p-1 text-[#6B635B] hover:text-red-700"
                          aria-label={`Delete ${item.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Manual Edit Item Modal */}
      {editingItem && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white dark:bg-[#1A1815] border border-[#E6DFD3] dark:border-[#2C2721] rounded-lg w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E6DFD3] dark:border-[#2C2721] pb-3">
              <h2 className="font-display text-2xl font-semibold">Edit Garment Attributes</h2>
              <button type="button" onClick={() => setEditingItem(null)} aria-label="Close edit modal">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium mb-1">Item Name</label>
                <input
                  type="text"
                  value={editingItem.name}
                  onChange={(e) => setEditingItem({ ...editingItem, name: e.target.value })}
                  className="w-full px-3 py-2 bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Type</label>
                  <select
                    value={editingItem.subCategory}
                    onChange={(e) =>
                      setEditingItem({
                        ...editingItem,
                        subCategory: e.target.value as WardrobeSubCategory,
                      })
                    }
                    className="w-full px-2.5 py-2 bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded"
                  >
                    {SUBCATEGORIES_BY_CATEGORY[editingItem.category].map((sub) => (
                      <option key={sub} value={sub}>
                        {sub}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium mb-1">Style</label>
                  <select
                    value={editingItem.style}
                    onChange={(e) =>
                      setEditingItem({
                        ...editingItem,
                        style: e.target.value as GarmentStyle,
                        formality: (['Casual', 'Smart Casual', 'Formal', 'Athletic'].includes(e.target.value)
                          ? e.target.value
                          : 'Smart Casual') as FormalityLevel,
                      })
                    }
                    className="w-full px-2.5 py-2 bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded"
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

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Colour Name</label>
                  <input
                    type="text"
                    value={editingItem.colorName}
                    onChange={(e) => setEditingItem({ ...editingItem, colorName: e.target.value })}
                    className="w-full px-3 py-2 bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Hex Code</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={/^#[0-9A-Fa-f]{6}$/.test(editingItem.colorHex) ? editingItem.colorHex : '#52734D'}
                      onChange={(e) =>
                        setEditingItem({ ...editingItem, colorHex: e.target.value.toUpperCase() })
                      }
                      className="w-9 h-8 rounded border border-[#E6DFD3]"
                    />
                    <input
                      type="text"
                      value={editingItem.colorHex}
                      onChange={(e) =>
                        setEditingItem({ ...editingItem, colorHex: e.target.value.toUpperCase() })
                      }
                      className="flex-1 px-2.5 py-2 font-mono bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">Fabric</label>
                  <input
                    type="text"
                    value={editingItem.fabric}
                    onChange={(e) => setEditingItem({ ...editingItem, fabric: e.target.value })}
                    className="w-full px-3 py-2 bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Pattern</label>
                  <select
                    value={editingItem.pattern}
                    onChange={(e) =>
                      setEditingItem({ ...editingItem, pattern: e.target.value as GarmentPattern })
                    }
                    className="w-full px-2.5 py-2 bg-[#FAF7F2] dark:bg-[#12100E] border border-[#E6DFD3] dark:border-[#2C2721] rounded"
                  >
                    {(['Solid', 'Striped', 'Checked', 'Printed', 'Textured'] as GarmentPattern[]).map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-[#E6DFD3] dark:border-[#2C2721] flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="px-4 py-2 text-xs text-[#6B635B]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    setWardrobeError(null);
                    await onUpdateItem(editingItem.id, editingItem);
                    setEditingItem(null);
                  } catch (err) {
                    setWardrobeError(err instanceof Error ? err.message : 'Update failed.');
                  }
                }}
                className="px-4 py-2 text-xs font-semibold bg-[#1C1917] dark:bg-[#C5A059] text-white dark:text-[#12100E] rounded"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
