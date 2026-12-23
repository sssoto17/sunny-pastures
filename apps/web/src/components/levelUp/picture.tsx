import { findTroughArt, Sprite } from "@/client/sprites";
import { AddOnSymbol, TipPicture } from "@/components/ui";

import type { Drawing, Reward } from "./rewards";

export interface RewardPictureProps {
	readonly reward: Reward;
}

/** One unlock as a picture that says what it is (#1486). */
export function RewardPicture({ reward }: RewardPictureProps) {
	const { drawing, mark, name, line } = reward;
	return <TipPicture size="small" picture={draw(drawing)} mark={mark} name={name} line={line} />;
}

/** A trough has art but no placeholder, so without the art its pen's feed stands in, as in the pen's panel. */
function draw(drawing: Drawing) {
	switch (drawing.kind) {
		case "sprite":
			return <Sprite id={drawing.id} alt="" />;
		case "addOn":
			return <AddOnSymbol addOn={drawing.id} />;
		case "trough": {
			const trough = findTroughArt();
			return trough === null ? (
				<Sprite id={drawing.feed} alt="" />
			) : (
				<img src={trough} alt="" crossOrigin="anonymous" />
			);
		}
	}
}
