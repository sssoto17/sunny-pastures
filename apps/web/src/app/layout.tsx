import "./globals.css";

import { Fredoka, Nunito } from "next/font/google";
import type { ReactNode } from "react";

import { findArtUrl } from "@/client/art";

// Fredoka for headings, Nunito for body (ADR-0010, "Settled direction"; #610). next/font
// self-hosts them at build time and exposes each as a CSS variable that globals.css reads.
const fredoka = Fredoka({ subsets: ["latin"], weight: ["500", "600"], variable: "--font-fredoka" });
const nunito = Nunito({ subsets: ["latin"], variable: "--font-nunito" });

export const metadata = {
	title: "Sunny Pastures",
	description: "A cosy farm and bakery idle game.",
	icons: listIcons(),
};

interface RootLayoutProps {
	children: ReactNode;
}

export default function RootLayout({ children }: RootLayoutProps) {
	return (
		<html lang="en" className={`${fredoka.variable} ${nunito.variable}`}>
			<body>{children}</body>
		</html>
	);
}

/**
 * The page's icons (#1366): the art's two PNGs, or the hand-drawn icons in public/ while the art is
 * unset, as in CI. Those two stay out of src/app/, since Next links a favicon.ico there on every
 * page, and a browser may then pick it over the art.
 */
function listIcons() {
	const tab = findArtUrl("icons/favicon-64.png");
	const home = findArtUrl("icons/favicon-180.png");
	if (tab === null || home === null) {
		return {
			icon: [
				{ url: "/favicon.ico", sizes: "32x32", type: "image/x-icon" },
				{ url: "/icon.svg", sizes: "any", type: "image/svg+xml" },
			],
		};
	}

	return {
		icon: { url: tab, sizes: "64x64", type: "image/png" },
		apple: { url: home, sizes: "180x180", type: "image/png" },
	};
}
