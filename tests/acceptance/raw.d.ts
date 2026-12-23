// A file imported as text, as Vite reads `?raw` (T14's supabase/config.toml, #1250). A file of its
// own, since ./context.d.ts is a module, where this would only extend one that exists.
declare module "*.toml?raw" {
	const text: string;
	export default text;
}
