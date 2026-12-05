'use strict';
(function exposeCubeCompetitionAI(root, build) {
  const api = build();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.CubeCompetitionAI = api;
})(typeof globalThis === 'undefined' ? this : globalThis, function buildCubeCompetitionAI() {
  const clone = value => JSON.parse(JSON.stringify(value));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const activeContestants = state => state.contestants.filter(person => person.status === 'active' && person.lives > 0);
  const squadFor = (state, contestantId) => state.tournamentState.squads.find(squad => squad.contestantId === contestantId);
  const leadOf = squad => squad.fighters.find(fighter => fighter.isLead);
  const healthRatio = squad => {
    const total = squad.fighters.reduce((sum, fighter) => sum + fighter.hp, 0);
    const max = squad.fighters.reduce((sum, fighter) => sum + fighter.maxHp, 0);
    return max ? total / max : 0;
  };
  const position = (state, squad) => state.tournamentState.positions.find(point => point.id === squad.positionId);
  const gear = contestant => Object.values(contestant.equipment).filter(Boolean);

  function preparationChoice(state, contestant) {
    const slots = contestant.companions.length;
    const currentPrepKey = contestant.id + ':' + state.tournament;
    const gearScore = item => (item.attack || 0) * 2 + (item.defense || 0) * 2 + (item.power || 0) * 2 +
      (item.support || 0) + (item.maxHp || 0) * .1;
    const upgrade = contestant.inventory.items.filter(item => ['weapon', 'armor', 'accessory'].includes(item.slot))
      .filter(item => !contestant.equipment[item.slot] || gearScore(item) > gearScore(contestant.equipment[item.slot]))
      .sort((a, b) => gearScore(b) - gearScore(a) || a.id.localeCompare(b.id))[0];
    if (upgrade) return { contestantId: contestant.id, action: 'equip', itemId: upgrade.id };
    const candidates = state.resources.map(resource => {
      let priority = -Infinity, action = null;
      if (resource.type === 'companion' && !resource.claimedBy && slots < state.rules.maxCompanions) {
        const own = contestant.companions.some(member => member.id === resource.itemId);
        if (!own) {
          const member = (globalThis.CubeCompetition?.companions || []).find(entry => entry.id === resource.itemId);
          const need = member?.role === 'Medic' && !contestant.companions.some(person => person.role === 'Medic') ? 9 : 0;
          priority = 88 + need - slots * 4;
          action = { action: 'claim', resourceId: resource.id };
        }
      } else if (resource.type === 'loot' && !resource.claimedBy) {
        const item = (globalThis.CubeCompetition?.loot || []).find(entry => entry.id === resource.itemId);
        const already = gear(contestant).some(entry => entry.slot === item?.slot) || contestant.inventory.items.some(entry => entry.id === item?.id);
        if (!already) { priority = 61; action = { action: 'claim', resourceId: resource.id }; }
      } else if (resource.type === 'training') {
        const used = resource.trainedBy.includes(currentPrepKey);
        if (!used && contestant.inventory.currency >= 10 && contestant.progression.level < 4) {
          priority = 49 - contestant.progression.level * 2;
          action = { action: 'train', resourceId: resource.id, targetId: 'lead' };
        }
      } else if (resource.type === 'clinic') {
        const used = resource.restedBy.includes(currentPrepKey);
        const health = contestant.hp / contestant.maxHp;
        if (!used && contestant.inventory.currency >= 10 && health < .82) {
          priority = 72 + (1 - health) * 12;
          action = { action: 'rest', resourceId: resource.id };
        }
      } else if (resource.type === 'shop' && contestant.inventory.currency >= 12) {
        const canHeal = contestant.hp / contestant.maxHp < .55 && contestant.inventory.currency >= 20 &&
          !contestant.inventory.items.some(item => item.heal);
        const canAmmo = contestant.combat.reserve < 8 && contestant.inventory.currency >= 12;
        if (canHeal) { priority = 57; action = { action: 'buy', resourceId: resource.id, itemId: 'field-kit' }; }
        else if (canAmmo) { priority = 31; action = { action: 'buy', resourceId: resource.id, itemId: 'ammo-box' }; }
      } else if (resource.type === 'vehicle' && !contestant.inventory.vehicleId && !resource.stolenBy) {
        priority = 24;
        action = { action: 'steal-vehicle', resourceId: resource.id };
      } else if (resource.type === 'hostile' && !(resource.engagedBy || []).includes(currentPrepKey)) {
        const partyPower = 16 + contestant.progression.level * 2 + contestant.companions.reduce((sum, member) => sum + member.power, 0) +
          gear(contestant).reduce((sum, item) => sum + (item.attack || 0) + (item.power || 0), 0);
        if (partyPower >= resource.rating - 8) { priority = 19; action = { action: 'engage', resourceId: resource.id }; }
      }
      if (!action) return null;
      return { resource, action, priority, distance: distance(contestant.location, resource.location) };
    }).filter(Boolean);
    candidates.sort((a, b) => b.priority - a.priority || a.distance - b.distance || a.resource.id.localeCompare(b.resource.id));
    const target = candidates[0];
    if (!target) return null;
    if (target.distance <= state.rules.interactionRange) return { contestantId: contestant.id, ...target.action };
    const stride = state.rules.walkSpeed;
    const scale = Math.min(1, stride / target.distance);
    return {
      contestantId: contestant.id,
      action: 'move',
      to: {
        x: contestant.location.x + (target.resource.location.x - contestant.location.x) * scale,
        z: contestant.location.z + (target.resource.location.z - contestant.location.z) * scale
      }
    };
  }

  function planPreparationTick(state, { includePlayer = false } = {}) {
    const tieOrder = state.tieOrder || state.contestants.map(person => person.id);
    return activeContestants(state).filter(person => includePlayer || !person.isPlayer)
      .sort((a, b) => tieOrder.indexOf(a.id) - tieOrder.indexOf(b.id))
      .map(person => preparationChoice(state, person)).filter(Boolean);
  }

  function advancePreparation(state, ticks, competition, options = {}) {
    let next = state;
    const events = [];
    const count = Math.min(ticks, state.preparation.ticksRemaining);
    for (let index = 0; index < count; index++) {
      const actions = planPreparationTick(next, options);
      const result = competition.advancePreparation(next, 1, [actions]);
      next = result.state;
      events.push(...result.events);
    }
    return { state: next, events };
  }

  function chooseTournamentAction(state, contestantId) {
    const squad = squadFor(state, contestantId);
    if (!squad || squad.status !== 'active') return null;
    const contestant = state.contestants.find(person => person.id === contestantId);
    const lead = leadOf(squad);
    const opponents = state.tournamentState.squads.filter(other => other.status === 'active' && other.contestantId !== contestantId);
    if (!opponents.length) return { type: 'guard' };
    const target = opponents.slice().sort((a, b) => healthRatio(a) - healthRatio(b) ||
      (leadOf(a).hp / leadOf(a).maxHp) - (leadOf(b).hp / leadOf(b).maxHp) || a.contestantId.localeCompare(b.contestantId))[0];
    const targetLead = leadOf(target);
    const ownLeadRatio = lead.hp / lead.maxHp;
    const enemyGunIntent = opponents.some(other => other.intents?.targetId === contestantId && other.intents?.type === 'shoot');
    const positionId = ownLeadRatio < .42 || enemyGunIntent ? 'glass' : squad.positionId;
    const effectType = lead.skill.type;
    const actionType = contestant.combat.focus > 0 ? 'skill' : contestant.combat.ammo > 0 ? 'shoot' : 'strike';
    const canExploit = effectType === targetLead.weakness;
    return {
      type: ownLeadRatio < .3 ? 'guard' : actionType,
      targetId: target.contestantId,
      positionId,
      attackType: canExploit ? effectType : actionType === 'shoot' ? 'Gun' : 'Impact'
    };
  }

  function planTournamentActions(state, excludedIds = []) {
    return Object.fromEntries(state.tournamentState.squads
      .filter(squad => squad.status === 'active' && !excludedIds.includes(squad.contestantId))
      .map(squad => [squad.contestantId, chooseTournamentAction(state, squad.contestantId)]));
  }

  return Object.freeze({
    planPreparationTick,
    advancePreparation,
    chooseTournamentAction,
    planTournamentActions
  });
});
