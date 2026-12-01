import { useTranslation } from 'react-i18next';
import { Check, Monitor, Moon, Sun, Palette, Languages } from 'lucide-react';
import { useAppearance, ACCENTS, type Density, type ThemeMode } from '@/lib/theme';
import { LANGUAGES, setLanguage, resolveLang } from '@/i18n';
import { Popover, PopoverContent, PopoverTrigger, Segmented, Tip, NativeSelect } from './ui/overlay';
import { Button } from './ui/primitives';
import { cn } from '@/lib/utils';

export function AppearanceControls({ className }: { className?: string }) {
  const { t, i18n } = useTranslation();
  const { mode, accent, density, setMode, setAccent, setDensity } = useAppearance();
  return (
    <div className={cn('space-y-4', className)}>
      <div>
        <div className="mb-1.5 text-xs font-medium text-muted-foreground">{t('appearance.mode')}</div>
        <Segmented<ThemeMode>
          label={t('appearance.mode')}
          value={mode}
          onChange={setMode}
          className="w-full [&>button]:flex-1 [&>button]:justify-center"
          options={[
            { value: 'light', label: t('appearance.light'), icon: <Sun /> },
            { value: 'dark', label: t('appearance.dark'), icon: <Moon /> },
            { value: 'system', label: t('appearance.system'), icon: <Monitor /> },
          ]}
        />
      </div>
      <div>
        <div className="mb-1.5 text-xs font-medium text-muted-foreground">{t('appearance.accent')}</div>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('appearance.accent')}>
          {ACCENTS.map((a) => (
            <Tip key={a.id} content={t(`appearance.accents.${a.id}`)}>
              <button
                type="button"
                role="radio"
                aria-checked={accent === a.id}
                aria-label={t(`appearance.accents.${a.id}`)}
                onClick={() => setAccent(a.id)}
                className={cn('flex size-7 cursor-pointer items-center justify-center rounded-full ring-offset-2 ring-offset-card transition-transform hover:scale-110', accent === a.id && 'ring-2 ring-foreground/60')}
                style={{ background: a.swatch }}
              >
                {accent === a.id && <Check className="size-3.5 text-white" strokeWidth={3} />}
              </button>
            </Tip>
          ))}
        </div>
      </div>
      <div>
        <div className="mb-1.5 text-xs font-medium text-muted-foreground">{t('appearance.density')}</div>
        <Segmented<Density>
          label={t('appearance.density')}
          value={density}
          onChange={setDensity}
          className="w-full [&>button]:flex-1 [&>button]:justify-center"
          options={[
            { value: 'compact', label: t('appearance.compact') },
            { value: 'default', label: t('appearance.default') },
            { value: 'round', label: t('appearance.round') },
          ]}
        />
      </div>
      <div>
        <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <Languages className="size-3.5" /> {t('appearance.language')}
        </div>
        <NativeSelect className="w-full" value={resolveLang(i18n.language)} onChange={(e) => void setLanguage(e.target.value)} aria-label={t('appearance.language')} data-testid="language-select">
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.name}
            </option>
          ))}
        </NativeSelect>
      </div>
    </div>
  );
}

export function ThemeMenu() {
  const { t } = useTranslation();
  return (
    <Popover>
      <Tip content={t('appearance.title')}>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={t('appearance.title')}>
            <Palette />
          </Button>
        </PopoverTrigger>
      </Tip>
      <PopoverContent align="end" className="w-80 p-4">
        <div className="mb-3 text-sm font-semibold">{t('appearance.title')}</div>
        <AppearanceControls />
      </PopoverContent>
    </Popover>
  );
}
