import cues from './cues.json'

export { At, Emblem, Fades, Mist, Room, goldText, ROMAN, TEAMS, TEAM_COLORS, teamX } from '../story3/common'

/** where each narrated line falls inside its scene (seconds from the scene's own 0:00), from the voice track */
export const at = (name: keyof typeof cues.lines) => cues.lines[name].at
export const dur = (name: keyof typeof cues.lines) => cues.lines[name].dur
/** the moment a word inside a line is spoken, in scene time: mk('harry', 'potter') is when he says "Potter" */
export const mk = (line: keyof typeof cues.lines, word: string) => cues.lines[line].at + ((cues.lines[line].marks as Record<string, number>)[word] ?? 0)
export const sceneSeconds = (n: number) => cues.scenes[n - 1].seconds
export const FILM4_TOTAL = cues.total
export const SCENE_COUNT = cues.scenes.length
