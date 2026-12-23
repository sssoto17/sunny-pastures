import { findTroughArt, Sprite } from "@/client/sprites";
import { AddOnSymbol, TipPicture } from "@/components/ui";

import type { Drawing, Reward } from "./rewards";

export interface RewardPictureProps {
	readonly reward: Reward;
	readonly size: "big" | "small";
}

/** One unlock as a picture that says what it is (#1486). */
export function RewardPicture({ reward, size }: RewardPictureProps) {
	const { drawing, mark, name, line, making } = reward;
	return (
		<TipPicture
			size={size}
			picture={draw(drawing)}
			mark={size === "small" ? mark : null}
			name={name}
			line={line}
			making={
				making && {
					from: making.from.map((id) => <Sprite key={id} id={id} alt="" />),
					to: <Sprite id={making.to} alt="" />,
				}
			}
		/>
	);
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
