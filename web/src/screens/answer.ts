import { submitAnswer } from '../api'
import { teamOf, type App } from '../app'
import { h } from '../dom'
import { handleSendError, type Panel } from './parts'

const ANSWER_MAX = 120

/**
 * Mode jeu, onglet « Réponse » : la réponse à l'énigme en cours. Elle s'imprime sur le ruban avec
 * le nom de l'équipe ; la première bonne réponse arrivée gagne.
 */
export function answerPanel(app: App, changed: () => void): Panel {
  const draft = app.answer
  const team = teamOf(app, app.party.my_name)

  const textarea = h('textarea', {
    id: 'reponse', rows: 2, maxlength: ANSWER_MAX, placeholder: 'Votre réponse…', enterkeyhint: 'done',
    class: 'answer-input',
  })
  textarea.value = draft.value
  textarea.addEventListener('input', () => {
    draft.value = textarea.value
    changed()
  })

  const el = h('section', { class: 'panel panel-answer' },
    h('div', { class: 'answer-card' },
      h('p', { class: 'answer-kicker' }, 'Rébus et devinettes'),
      h('p', { class: 'answer-title' }, 'L’énigme est sur le ruban.'),
      h('p', { class: 'lead' }, '3 essais par équipe et par énigme : réfléchissez ensemble avant d’envoyer. La première équipe à trouver gagne le plus de points.')),
    h('label', { for: 'reponse', class: 'field' },
      h('span', { class: 'field-head' }, h('span', { class: 'field-label' }, 'Votre réponse')), textarea),
    team
      ? h('p', { class: 'answer-team', style: `--team: ${team.color}` },
        h('span', { class: 'team-dot', 'aria-hidden': 'true' }), `Elle partira au nom des ${team.name}.`)
      : null,
  )

  return {
    el,
    ready: () => draft.value.trim().length > 0,
    async send() {
      try {
        const text = draft.value.trim()
        const sent = await submitAnswer(app.code, text)
        app.nextAllowedAt = new Date(sent.next_allowed_at)
        app.lastSent = { kind: 'text', text, style: { font: 'hand', size: 'L', marks: {} }, at: new Date() }
        draft.value = ''
        textarea.value = ''
        app.go('sent')
      } catch (error) {
        await handleSendError(app, error)
      }
    },
  }
}
