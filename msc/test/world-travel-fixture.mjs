import {fileURLToPath} from "node:url";
// Product fixtures belong to the game; component implementation does not import them.
export const worldTravelRoot=fileURLToPath(new URL("../../projects/world-travel/",import.meta.url));
