import { claimName, claimTeam, GuestError } from '../api'
import { firstTab, isGame, namesToPick, type App } from '../app'
import { h, icon, tape } from '../dom'
import * as icons from '../icons'
import { isFamily } from '../mode'
import { header, infoCard } from './parts'

/** Choisir son nom de scène (maquette Main.dc.html). */
export function nameScreen(app: App) {
  let picked: string | null = null
  const grid = h('div', { class: 'names', role: 'radiogroup', 'aria-labelledby': 'names-title' })
  const cta = h('button', { type: 'button', class: 'cta', disabled: true },
    isGame(app) ? 'C’est mon équipe !' : isFamily ? 'J’assume ce pseudo' : 'C’est moi, en piste !', icon(icons.arrow))

  function card({ name, taken }: { name: string; taken: boolean }, i: number) {
      const selected = picked === name
      return h('button', {
        type: 'button',
        role: 'radio',
        class: 'name-card',
        style: `--tilt: ${i % 2 === 0 ? -1.4 : 1.2}deg`,
        'aria-label': taken ? `${name}, déjà pris` : name,
        'aria-checked': String(selected),
        'aria-disabled': taken ? 'true' : null,
        disabled: taken,
        onclick: () => {
          picked = name
          render()
          grid.querySelector<HTMLElement>('[aria-checked="true"]')?.focus()
        },
      },
      selected ? tape('tape-name') : null,
      h('span', { class: 'name-label' }, name),
      taken ? h('span', { class: 'taken' }, 'déjà pris') : null)
  }

  function render() {
    if (isGame(app)) {
      // Mode jeu : on choisit son équipe (plusieurs téléphones par équipe), pas son prénom.
      grid.className = 'teams'
      grid.replaceChildren(...app.party.teams.map((team, t) => {
        const selected = picked === team.name
        return h('button', {
          type: 'button', role: 'radio', class: 'team-card', style: `--team: ${team.color}; --tilt: ${[-1.2, 0.9, -0.6][t % 3]}deg`,
          'aria-checked': String(selected),
          onclick: () => {
            picked = team.name
            render()
            grid.querySelector<HTMLElement>('[aria-checked="true"]')?.focus()
          },
        },
        selected ? tape('tape-name') : null,
        h('span', { class: 'team-card-name' }, h('span', { class: 'team-dot', 'aria-hidden': 'true' }), team.name),
        h('span', { class: 'team-card-members' }, team.members.join(' · ')))
      }))
    } else {
      grid.replaceChildren(...namesToPick(app).map(card))
    }
    if (!isGame(app) && namesToPick(app).length === 0) {
      grid.replaceChildren(h('p', { class: 'lead' }, 'L’hôte n’a pas encore préparé de noms. Patiente un instant, puis recharge la page.'))
    }
    cta.disabled = picked === null
  }

  cta.addEventListener('click', async () => {
    if (!picked) return
    cta.disabled = true
    try {
      if (isGame(app)) await claimTeam(app.code, picked)
      else await claimName(app.code, picked)
      await app.refresh()
      app.go(firstTab)
    } catch (error) {
      app.toast(error instanceof GuestError ? error.message : 'Oups, réessaie.')
      if (error instanceof GuestError && error.code === 'already_named') {
        await app.refresh()
        app.go(firstTab)
        return
      }
      // Nom pris entre-temps : on relit la liste.
      picked = null
      await app.refresh().catch(() => {})
      render()
    }
  })

  render()
  return h('main', { class: 'screen screen-name' },
    header({ party: app.party.name }),
    infoCard(),
    h('div', { class: 'intro' },
      h('h1', { id: 'names-title', class: 'title' }, isGame(app) ? 'Quelle est ton équipe\u00a0?' : isFamily ? 'Choisis ton pseudo' : 'Choisis ton nom de scène'),
      h('p', { class: 'lead' }, isGame(app)
        ? 'Tes photos et tes réponses rapportent des points à ton équipe.'
        : isFamily
          ? 'Il signera tes envois. À nous de deviner qui se cache derrière. Premier arrivé, premier servi !'
          : 'Il signera chacun de tes envois. Premier arrivé, premier servi !'),
    ),
    grid,
    h('div', { class: 'bottom' }, cta),
  )
}
