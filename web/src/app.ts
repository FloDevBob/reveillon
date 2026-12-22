import type { Layout, Party, TextStyle } from './api'
import { isFamily } from './mode'

/** Onglets de l'écran d'envoi. */
export type Tab = 'answer' | 'text' | 'photo' | 'sticker'

export type Screen = 'code' | 'loading' | 'name' | Tab | 'sent' | 'closed' | 'offline'

/** Ce qui vient de partir, pour l'animation « Ça déroule ! ». */
export type LastSent =
  | { kind: 'text'; text: string; style: TextStyle; at: Date }
  | { kind: 'photo'; url: string; layout: Layout; caption: string; at: Date }
  | { kind: 'sticker'; sticker: string; caption: string; at: Date }

export interface PhotoDraft {
  blob: Blob
  url: string
  /** Largeur / hauteur : la photo garde son format, jamais recadrée. */
  ratio: number
  /** Aperçu de la trame « Points », calculé à la demande. */
  pointsUrl?: string
}

/** État partagé par les écrans. Pas d'historique : rien n'est gardé au-delà de la session de l'onglet. */
export interface App {
  code: string
  party: Party
  /** Brouillon du texte, gardé quand on passe d'un onglet à l'autre. */
  text: { value: string; style: TextStyle }
  photo: { draft: PhotoDraft | null; layout: Layout; caption: string }
  sticker: { id: string | null; caption: string }
  /** Mode jeu : brouillon de la réponse à l'énigme. */
  answer: { value: string }
  /** Prochain envoi autorisé par le serveur (délai minimum). */
  nextAllowedAt: Date
  lastSent: LastSent | null
  go(screen: Screen): void
  /** Message d'erreur passager, lu par les lecteurs d'écran. */
  toast(message: string): void
  /** Relit la soirée (noms pris, messages prêts, délai). */
  refresh(): Promise<void>
}

/** Mode jeu : la soirée a des équipes, et on joue sur place. */
export function isGame(app: App): boolean {
  return !isFamily && (app.party.teams ?? []).length > 0
}

/** Les noms à choisir : en version famille, les pseudos, sans les prénoms des joueurs. */
export function namesToPick(app: App) {
  const players = new Set((app.party.teams ?? []).flatMap((team) => team.members))
  return app.party.names.filter(({ name }) => !players.has(name))
}

/** Premier onglet : toujours « Écrire » (« Réponse » ne sert que pendant les rébus, elle est en dernier). */
export const firstTab: Tab = 'text'

/** L'équipe de l'invité, en mode jeu (son nom est celui de l'équipe choisie). */
export function teamOf(app: App, name: string | null) {
  return (app.party.teams ?? []).find((team) => name !== null && (team.name === name || team.members.includes(name)))
}

/** Secondes avant le prochain envoi (0 si c'est possible tout de suite). */
export function secondsToWait(app: App): number {
  return Math.max(0, Math.ceil((app.nextAllowedAt.getTime() - Date.now()) / 1000))
}
