import { redirect } from 'react-router';

export const clientLoader = () => redirect('/ops/reports');
export { HydrateFallback } from '@/components/PageLoading';
export default function OpsIndex() { return null; }
