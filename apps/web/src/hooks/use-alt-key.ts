import { useEffect, useRef, type RefObject } from "react";

/** Alt held: turns a clip body drag into a slip (see element-interaction-controller). */
export function useAltKey(): RefObject<boolean> {
	const isAltHeldRef = useRef(false);

	useEffect(() => {
		const handleKeyDown = ({ key }: KeyboardEvent) => {
			if (key === "Alt") {
				isAltHeldRef.current = true;
			}
		};

		const handleKeyUp = ({ key }: KeyboardEvent) => {
			if (key === "Alt") {
				isAltHeldRef.current = false;
			}
		};

		// Alt+Tab away leaves the key "held" from our point of view forever.
		const handleBlur = () => {
			isAltHeldRef.current = false;
		};

		document.addEventListener("keydown", handleKeyDown);
		document.addEventListener("keyup", handleKeyUp);
		window.addEventListener("blur", handleBlur);

		return () => {
			document.removeEventListener("keydown", handleKeyDown);
			document.removeEventListener("keyup", handleKeyUp);
			window.removeEventListener("blur", handleBlur);
		};
	}, []);

	return isAltHeldRef;
}
