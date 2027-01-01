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
    <img
      src="/icon-192.png?v=2"
      alt="小白掌櫃"
      className={`${className} rounded-2xl object-cover border-2 select-none`}
      style={{ borderColor: 'var(--border-color)' }}
      draggable={false}
    />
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
