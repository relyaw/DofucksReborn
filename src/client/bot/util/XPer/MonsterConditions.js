export const koalakHair = {text:'Pelos de koalak · Índigo o reineta',value:751,ids:[751,754]};

export class MonsterCondition {
  constructor(mobId, condition, count, ids) {
    if (['<', '>', '='].indexOf(condition) === -1) {
      return new Error("Condition must be '<', '>', or '='")
    }
    this.mobId = mobId;
    this.ids = [...new Set([mobId, ...(Array.isArray(ids) ? ids : [])].map(Number).filter(Number.isInteger))];
    this.condition = condition;
    this.count = count;
  }

  respects(mobId, count) {
    // if mob given is different, then we consider it respects
    if (mobId != this.mobId
      || (this.condition == '>' && count > this.count)
      || (this.condition == '<' && count < this.count)
      || (this.condition == '=' && count == this.count)) {
      return true;
    }
    return false;
  }
}

export class MonsterConditions {
  constructor() {
    this.conditions = [];
  }

  respectsConditions(staticInfos) {
    const counts = this.getMobData(staticInfos);
    return this.conditions.every(condition => {
      const total = condition.ids.reduce((sum,id) => sum + (counts[id] || 0), 0);
      return condition.respects(condition.mobId, total);
    });
  }

  getMobData(staticInfos) {
    const counts = {};
    for (const creature of [staticInfos.mainCreatureLightInfos, ...(staticInfos.underlings || [])]) {
      const id = creature?.creatureGenericId ?? creature?.staticInfos?.creatureGenericId;
      if (id != null) counts[id] = (counts[id] || 0) + 1;
    }
    return counts;
  }
}

export default MonsterConditions;
