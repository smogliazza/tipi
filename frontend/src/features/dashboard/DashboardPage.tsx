import { PageHeading } from '../../components/PageHeading';
import { useMe } from '../session/useMe';
import { Translator } from './Translator';

/** Inicio (ADR-0019): solo traducir y guardar. Lo demás está en "Más". */
export function DashboardPage() {
  const me = useMe().data;
  if (!me) return null;
  return (
    <>
      <PageHeading title="Traducir">¿Qué querés aprender hoy?</PageHeading>
      <Translator me={me} />
    </>
  );
}
