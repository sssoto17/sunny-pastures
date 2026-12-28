// Lets Node 24 run the sim's TypeScript as it stands (type stripping): a resolve hook maps the sim's
// `.js` import paths to their `.ts` files. Import this module first, then `import()` the sim's.
import { registerHooks } from "node:module";

registerHooks({
	resolve(specifier, context, next) {
		try {
			return next(specifier, context);
		} catch (error) {
			const isSimPath = specifier.startsWith(".") && specifier.endsWith(".js");
			if (!isSimPath || error?.code !== "ERR_MODULE_NOT_FOUND") throw error;
			return next(`${specifier.slice(0, -3)}.ts`, context);
		}
	},
});
