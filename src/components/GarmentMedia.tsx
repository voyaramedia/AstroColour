import React, { useState } from 'react';
import type { WardrobeItem } from '../types.ts';

interface GarmentMediaProps {
  item: Pick<WardrobeItem, 'name' | 'category' | 'subCategory' | 'colorHex' | 'colorName' | 'imageUrl'>;
  className?: string;
}

function getContrastingStroke(hex: string): string {
  const cleaned = hex.replace('#', '').trim();
  const full =
    cleaned.length === 3
      ? cleaned
          .split('')
          .map((c) => c + c)
          .join('')
      : cleaned.padEnd(6, '0');
  const r = parseInt(full.slice(0, 2), 16) || 120;
  const g = parseInt(full.slice(2, 4), 16) || 120;
  const b = parseInt(full.slice(4, 6), 16) || 120;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#27272A' : '#F4F0E6';
}

const GarmentSvg: React.FC<{ item: GarmentMediaProps['item'] }> = ({ item }) => {
  const fill = item.colorHex || '#52734D';
  const stroke = getContrastingStroke(fill);
  const sub = item.subCategory;

  const renderShape = () => {
    if (sub.includes('Shirt') || sub === 'Kurta' || sub === 'Ethnic Wear') {
      return (
        <g>
          <path
            d="M44 26 L62 20 L78 20 L96 26 L118 46 L108 66 L94 56 L94 114 L46 114 L46 56 L32 66 L22 46 Z"
            fill={fill}
            stroke="#18181B"
            strokeOpacity="0.22"
            strokeWidth="1.4"
          />
          <path d="M58 20 L70 34 L82 20" fill="none" stroke={stroke} strokeOpacity="0.7" strokeWidth="1.4" />
          <line x1="70" y1="34" x2="70" y2="112" stroke={stroke} strokeOpacity="0.4" strokeWidth="1.2" />
          <circle cx="70" cy="48" r="1.6" fill={stroke} fillOpacity="0.65" />
          <circle cx="70" cy="64" r="1.6" fill={stroke} fillOpacity="0.65" />
          <circle cx="70" cy="80" r="1.6" fill={stroke} fillOpacity="0.65" />
          <circle cx="70" cy="96" r="1.6" fill={stroke} fillOpacity="0.65" />
        </g>
      );
    }

    if (sub === 'Blazer' || sub === 'Jacket') {
      return (
        <g>
          <path
            d="M42 26 L60 19 L80 19 L98 26 L120 50 L110 112 L94 110 L94 56 L92 114 L48 114 L46 56 L30 110 L20 50 Z"
            fill={fill}
            stroke="#18181B"
            strokeOpacity="0.24"
            strokeWidth="1.4"
          />
          <path d="M58 20 L70 54 L82 20" fill="none" stroke={stroke} strokeOpacity="0.7" strokeWidth="1.5" />
          <line x1="54" y1="84" x2="64" y2="84" stroke={stroke} strokeOpacity="0.5" strokeWidth="1.4" />
          <line x1="76" y1="84" x2="86" y2="84" stroke={stroke} strokeOpacity="0.5" strokeWidth="1.4" />
        </g>
      );
    }

    if (sub === 'T-Shirt' || sub === 'Sweater' || sub === 'Hoodie' || sub === 'Sweatshirt') {
      return (
        <g>
          <path
            d="M44 26 Q70 36 96 26 L118 46 L106 64 L94 56 L94 112 L46 112 L46 56 L34 64 L22 46 Z"
            fill={fill}
            stroke="#18181B"
            strokeOpacity="0.22"
            strokeWidth="1.4"
          />
          {sub === 'Hoodie' && (
            <path d="M50 26 Q70 10 90 26" fill={fill} stroke="#18181B" strokeOpacity="0.25" strokeWidth="1.4" />
          )}
          <path d="M54 26 Q70 38 86 26" fill="none" stroke={stroke} strokeOpacity="0.55" strokeWidth="1.5" />
        </g>
      );
    }

    if (item.category === 'lower') {
      const isShorts = sub === 'Shorts';
      return (
        <g>
          <path
            d={
              isShorts
                ? 'M44 22 L96 22 L102 76 L76 76 L70 50 L64 76 L38 76 Z'
                : 'M45 20 L95 20 L100 116 L76 116 L70 56 L64 116 L40 116 Z'
            }
            fill={fill}
            stroke="#18181B"
            strokeOpacity="0.22"
            strokeWidth="1.4"
          />
          <line x1="45" y1="29" x2="95" y2="29" stroke={stroke} strokeOpacity="0.45" strokeWidth="1.2" />
          <line x1="70" y1="22" x2="70" y2="42" stroke={stroke} strokeOpacity="0.45" strokeWidth="1.2" />
        </g>
      );
    }

    if (item.category === 'footwear') {
      return (
        <g>
          <path
            d={
              sub === 'Boots'
                ? 'M32 34 L58 34 L62 72 L108 82 Q116 86 114 98 L30 98 Z'
                : 'M28 60 L54 54 L72 72 L108 78 Q116 84 114 96 L28 96 Z'
            }
            fill={fill}
            stroke="#18181B"
            strokeOpacity="0.24"
            strokeWidth="1.4"
          />
          <line x1="28" y1="90" x2="114" y2="90" stroke={stroke} strokeOpacity="0.5" strokeWidth="2" />
        </g>
      );
    }

    if (sub === 'Watch') {
      return (
        <g>
          <rect x="59" y="16" width="22" height="24" rx="2" fill={fill} stroke="#18181B" strokeOpacity="0.24" strokeWidth="1.3" />
          <rect x="59" y="96" width="22" height="24" rx="2" fill={fill} stroke="#18181B" strokeOpacity="0.24" strokeWidth="1.3" />
          <circle cx="70" cy="68" r="24" fill="#F4F0E6" stroke="#3F3F46" strokeWidth="3" />
          <line x1="70" y1="68" x2="70" y2="54" stroke="#18181B" strokeWidth="1.8" strokeLinecap="round" />
          <line x1="70" y1="68" x2="80" y2="72" stroke="#18181B" strokeWidth="1.5" strokeLinecap="round" />
        </g>
      );
    }

    if (sub === 'Sunglasses') {
      return (
        <g>
          <rect x="24" y="54" width="38" height="24" rx="6" fill={fill} stroke="#18181B" strokeOpacity="0.3" strokeWidth="2" />
          <rect x="78" y="54" width="38" height="24" rx="6" fill={fill} stroke="#18181B" strokeOpacity="0.3" strokeWidth="2" />
          <path d="M62 62 Q70 57 78 62" fill="none" stroke="#18181B" strokeWidth="2.2" />
        </g>
      );
    }

    if (sub === 'Belt') {
      return (
        <g>
          <rect x="22" y="56" width="84" height="18" rx="3" fill={fill} stroke="#18181B" strokeOpacity="0.25" strokeWidth="1.4" />
          <rect x="96" y="53" width="20" height="24" rx="3" fill="none" stroke="#71717A" strokeWidth="2.5" />
        </g>
      );
    }

    return (
      <g>
        <path
          d="M36 48 L104 48 L110 108 L30 108 Z"
          fill={fill}
          stroke="#18181B"
          strokeOpacity="0.22"
          strokeWidth="1.4"
        />
        <path d="M52 48 Q52 24 70 24 Q88 24 88 48" fill="none" stroke="#18181B" strokeOpacity="0.45" strokeWidth="2.2" />
      </g>
    );
  };

  return (
    <div className="w-full h-full flex items-center justify-center bg-[#F3EFE6] dark:bg-[#221E1A] relative overflow-hidden">
      <svg
        viewBox="0 0 140 136"
        className="w-3/4 h-3/4 drop-shadow-xs"
        role="img"
        aria-label={`${item.name} illustration`}
      >
        {renderShape()}
      </svg>
      <span
        className="absolute bottom-2.5 right-2.5 w-3.5 h-3.5 rounded-full border border-black/20 dark:border-white/25"
        style={{ backgroundColor: item.colorHex }}
        title={`${item.colorName} (${item.colorHex})`}
      />
    </div>
  );
};

export const GarmentMedia: React.FC<GarmentMediaProps> = ({ item, className = '' }) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (item.imageUrl && !imgFailed) {
    return (
      <div className={`relative overflow-hidden bg-[#F3EFE6] dark:bg-[#221E1A] ${className}`}>
        <img
          src={item.imageUrl}
          alt={`${item.name} in ${item.colorName}`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden bg-[#F3EFE6] dark:bg-[#221E1A] ${className}`}>
      <GarmentSvg item={item} />
    </div>
  );
};
