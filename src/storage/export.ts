/** Export a project as one HTML file. Loaded with import() so the player bundle stays out of the studio's start-up code. */
import playerJs from 'virtual:basik-player';
import type { Project } from '../game/project';
import { buildStandaloneHtml } from './standalone';

export async function exportStandalone(project: Project): Promise<string> {
  return buildStandaloneHtml(project, playerJs);
}
