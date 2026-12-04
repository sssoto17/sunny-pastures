import Game from "@/components/Game";

export default function Home() {
	return (
		<main>
			{/* The map fills the screen, so the page's title is for screen readers (#612). */}
			<div className="sr-only">
				<h1>Sunny Pastures</h1>
			</div>
			<Game />
		</main>
	);
}
