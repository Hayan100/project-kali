import { useAppTheme } from '@/lib/app-theme';
import { APP_NAME } from '@/lib/brand';

export function AppLogo({ className }: { className?: string }) {
  const dark = useAppTheme(s => s.dark);
  return <img src={dark ? '/logo-dark.webp' : '/logo.webp'} alt={APP_NAME} width={1047} height={454} className={className} />;
}
