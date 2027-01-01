import React from 'react';
import {
  Utensils,
  TrainFront,
  ShoppingBasket,
  ShoppingBag,
  Clapperboard,
  Home,
  HeartPulse,
  GraduationCap,
  Gift,
  Wallet,
  Sparkles,
  Briefcase,
  TrendingUp,
  BadgeDollarSign,
  Receipt,
} from 'lucide-react';

export function XiaoBaiMascot({ className = 'w-11 h-11' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={className}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-label="小白掌櫃"
    >
      <rect x="4" y="4" width="56" height="56" rx="16" fill="#FACC15" stroke="#1E1B18" strokeWidth="3.5" />
      {/* Cute white cat / bao ears */}
      <path
        d="M17 25L21 13L30 20"
        fill="#FFFFFF"
        stroke="#1E1B18"
        strokeWidth="3.2"
        strokeLinejoin="round"
      />
      <path
        d="M47 25L43 13L34 20"
        fill="#FFFFFF"
        stroke="#1E1B18"
        strokeWidth="3.2"
        strokeLinejoin="round"
      />
      <path d="M20 21L22 16.5L26 19.5" fill="#FDA4AF" />
      <path d="M44 21L42 16.5L38 19.5" fill="#FDA4AF" />
      {/* Head */}
      <circle cx="32" cy="36" r="18" fill="#FFFFFF" stroke="#1E1B18" strokeWidth="3.2" />
      {/* Little green Cha Chaan Teng visor / coin badge */}
      <circle cx="32" cy="21" r="5" fill="#10B981" stroke="#1E1B18" strokeWidth="2.5" />
      <path d="M32 18.5V23.5M30 21H34" stroke="#FEF08A" strokeWidth="2" strokeLinecap="round" />
      {/* Eyes */}
      <circle cx="25" cy="35" r="2.7" fill="#1E1B18" />
      <circle cx="39" cy="35" r="2.7" fill="#1E1B18" />
      <circle cx="24" cy="34" r="0.9" fill="#FFFFFF" />
      <circle cx="38" cy="34" r="0.9" fill="#FFFFFF" />
      {/* Rosy cheeks */}
      <ellipse cx="19.5" cy="40" rx="3" ry="1.8" fill="#FDA4AF" />
      <ellipse cx="44.5" cy="40" rx="3" ry="1.8" fill="#FDA4AF" />
      {/* Smile */}
      <path d="M28 41.5Q32 45.5 36 41.5" stroke="#EF4444" strokeWidth="2.8" strokeLinecap="round" />
    </svg>
  );
}

export function CategoryIcon({
  iconKey,
  className = 'w-4 h-4',
}: {
  iconKey: string;
  className?: string;
}): React.ReactElement {
  switch (iconKey) {
    case 'food':
      return <Utensils className={className} />;
    case 'transport':
      return <TrainFront className={className} />;
    case 'groceries':
      return <ShoppingBasket className={className} />;
    case 'shopping':
      return <ShoppingBag className={className} />;
    case 'entertainment':
      return <Clapperboard className={className} />;
    case 'housing':
      return <Home className={className} />;
    case 'health':
      return <HeartPulse className={className} />;
    case 'education':
      return <GraduationCap className={className} />;
    case 'gifts':
      return <Gift className={className} />;
    case 'salary':
      return <Wallet className={className} />;
    case 'bonus':
      return <Sparkles className={className} />;
    case 'side_income':
      return <Briefcase className={className} />;
    case 'investment':
      return <TrendingUp className={className} />;
    case 'rebate':
      return <BadgeDollarSign className={className} />;
    default:
      return <Receipt className={className} />;
  }
}
