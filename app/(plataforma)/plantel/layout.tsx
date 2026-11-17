import { PestanasConvocatorias } from '@/components/centro/PestanasConvocatorias';

export default function PlantelLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PestanasConvocatorias />
      {children}
    </>
  );
}
