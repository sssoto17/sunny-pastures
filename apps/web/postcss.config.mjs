// Tailwind CSS v4 runs as a PostCSS plugin in Next.js (ADR-0010, section 6; #610).
const config = {
	plugins: {
		"@tailwindcss/postcss": {},
	},
};

export default config;
