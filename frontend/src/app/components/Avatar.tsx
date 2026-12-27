import { Camera, User } from 'lucide-react';
import React from 'react';
import type { ChronosUser } from '@/core/types';

export interface AvatarPreset {
  id: number;
  label: string;
  gradient: string;
}

export const AVATAR_PRESETS: AvatarPreset[] = [
  { id: 0, label: '赤焰', gradient: 'linear-gradient(135deg, #E8521A 0%, #F59E0B 100%)' },
  { id: 1, label: '曜石', gradient: 'linear-gradient(135deg, #1E2028 0%, #484C5B 100%)' },
  { id: 2, label: '琥珀', gradient: 'linear-gradient(135deg, #B45309 0%, #F59E0B 100%)' },
  { id: 3, label: '松烟', gradient: 'linear-gradient(135deg, #0F766E 0%, #2DD4BF 100%)' },
  { id: 4, label: '青瓷', gradient: 'linear-gradient(135deg, #334155 0%, #94A3B8 100%)' },
  { id: 5, label: '绛紫', gradient: 'linear-gradient(135deg, #581C87 0%, #A855F7 100%)' },
  { id: 6, label: '丹砂', gradient: 'linear-gradient(135deg, #9F1239 0%, #FB7185 100%)' },
  { id: 7, label: '暮云', gradient: 'linear-gradient(135deg, #1D4ED8 0%, #60A5FA 100%)' },
];

const MAX_FILE_BYTES = 15 * 1024 * 1024;
const MAX_DATA_URL_LEN = 500_000;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('无法读取图片内容'));
    };
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片解码失败，请换一张 JPG/PNG/WebP'));
    img.src = src;
  });
}

function drawCroppedSquare(img: HTMLImageElement, targetSize: number, quality: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = targetSize;
  canvas.height = targetSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('当前浏览器不支持图片裁剪');

  const sw = img.naturalWidth || img.width;
  const sh = img.naturalHeight || img.height;
  const side = Math.min(sw, sh);
  const sx = Math.max(0, (sw - side) / 2);
  const sy = Math.max(0, (sh - side) / 2);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetSize, targetSize);
  ctx.drawImage(img, sx, sy, side, side, 0, 0, targetSize, targetSize);

  return canvas.toDataURL('image/jpeg', quality);
}

/**
 * Validates, center-crops, and compresses a user-selected image file to a base64 JPEG data URL
 * guaranteed to fit within the backend AVATAR_DATA_MAX (700,000 chars) constraint.
 */
export async function processAvatarFile(file: File): Promise<string> {
  if (!file.type || !file.type.startsWith('image/')) {
    throw new Error('请选择图片文件（JPG / PNG / WebP / GIF）');
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('图片体积过大，请选择 15MB 以内的图片');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImage(rawDataUrl);

  let encoded = drawCroppedSquare(img, 256, 0.86);
  if (encoded.length > MAX_DATA_URL_LEN) {
    encoded = drawCroppedSquare(img, 192, 0.72);
  }
  if (encoded.length > MAX_DATA_URL_LEN) {
    throw new Error('压缩后图片仍过大，请换一张分辨率更低的图片');
  }
  return encoded;
}

export type AvatarSize = 'sm' | 'md' | 'lg' | 'xl';

const SIZE_CLASSES: Record<AvatarSize, string> = {
  sm: 'size-8 rounded-[10px] text-xs',
  md: 'size-10 rounded-[13px] text-sm',
  lg: 'size-12 rounded-[15px] text-base',
  xl: 'size-20 rounded-[24px] text-2xl',
};

const ICON_SIZES: Record<AvatarSize, string> = {
  sm: 'size-3.5',
  md: 'size-4',
  lg: 'size-5',
  xl: 'size-8',
};

interface UserAvatarProps {
  user: ChronosUser | null;
  avatarIndexOverride?: number;
  avatarDataOverride?: string;
  size?: AvatarSize;
  editable?: boolean;
  className?: string;
}

function getInitial(user: ChronosUser | null): string {
  if (!user) return '';
  const source = (user.nickname || user.email || '').trim();
  if (!source) return 'U';
  return source.slice(0, 1).toUpperCase();
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  user,
  avatarIndexOverride,
  avatarDataOverride,
  size = 'md',
  editable = false,
  className = '',
}) => {
  const avatarData = avatarDataOverride !== undefined ? avatarDataOverride : user?.avatarData || '';
  const rawIdx = avatarIndexOverride !== undefined ? avatarIndexOverride : user?.avatar ?? 0;
  const preset = AVATAR_PRESETS[((rawIdx % AVATAR_PRESETS.length) + AVATAR_PRESETS.length) % AVATAR_PRESETS.length];
  const initial = getInitial(user);

  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden font-bold text-white ring-1 ring-black/10 shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_4px_12px_rgba(24,20,18,0.12)] dark:ring-white/20 ${SIZE_CLASSES[size]} ${className}`}
      style={!avatarData && user ? { background: preset.gradient } : undefined}
    >
      {avatarData ? (
        <img
          src={avatarData}
          alt={user?.nickname || user?.email || '用户头像'}
          className="size-full object-cover"
        />
      ) : user ? (
        <span className="select-none drop-shadow-sm">{initial}</span>
      ) : (
        <span className="flex size-full items-center justify-center bg-black/[0.06] text-neutral-600 dark:bg-white/[0.1] dark:text-neutral-300">
          <User className={ICON_SIZES[size]} />
        </span>
      )}

      {editable && (
        <span
          aria-hidden="true"
          className="absolute right-0 bottom-0 flex size-6 items-center justify-center rounded-tl-xl bg-black/55 text-white backdrop-blur-md"
        >
          <Camera className="size-3" />
        </span>
      )}
    </div>
  );
};
