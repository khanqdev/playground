import { InjectionToken } from "@angular/core";
import type { GameContext } from "@playground/sdk";

export const GAME_CTX = new InjectionToken<GameContext>("GAME_CTX");
