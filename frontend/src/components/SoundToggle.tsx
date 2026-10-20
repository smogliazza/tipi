import { Volume2, VolumeX } from 'lucide-react';
import { playSound, useSoundsEnabled } from '../lib/sound/sounds';
import { Button } from './Button';

/** Botón rápido para silenciar o activar los sonidos (por ejemplo, en clase). */
export function SoundToggle() {
  const [enabled, setEnabled] = useSoundsEnabled();
  return (
    <Button
      variant="ghost"
      aria-pressed={enabled}
      aria-label="Sonidos"
      title={enabled ? 'Silenciar sonidos' : 'Activar sonidos'}
      className="text-muted"
      onClick={() => {
        setEnabled(!enabled);
        if (!enabled) playSound('correct');
      }}
    >
      {enabled ? <Volume2 className="size-6" aria-hidden /> : <VolumeX className="size-6" aria-hidden />}
    </Button>
  );
}
