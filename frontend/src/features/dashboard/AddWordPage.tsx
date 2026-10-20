import { Card } from '../../components/Feedback';
import { PageHeading } from '../../components/PageHeading';
import { useMe } from '../session/useMe';
import { AddWordForm } from './AddWordForm';

export function AddWordPage() {
  const me = useMe().data;
  if (!me) return null;
  return (
    <>
      <PageHeading title="Agregar una palabra" />
      <Card>
        <AddWordForm me={me} />
      </Card>
    </>
  );
}
