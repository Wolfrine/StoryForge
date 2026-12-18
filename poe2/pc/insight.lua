-- Runs in a disposable engine. All comparisons start at the same saved socket
-- group and configuration. Never remove or overwrite a live character item.
return function(b, args, refresh)
  local calc, raw = b.calcsTab:GetMiscCalculator()
  local groupNo=b.mainSocketGroup
  local groups=b.skillsTab.socketGroupList
  local group=groups[groupNo]
  local env=b.calcsTab.mainEnv
  local active=env.player.mainSkill
  local out={skills={},paths={},lines={},supports={},uniques={},craft={},errors={},tests=0}
  -- Class starts can replace both the name and the stats at the same tree ID.
  -- Read the loaded build before any experiment. Only differences leave the PC.
  out.passiveInfo={}
  for _,p in pairs(b.spec.nodes) do
    if p.id and p.x and p.y and p.type~='OnlyImage' and not p.alloc then
      out.passiveInfo[#out.passiveInfo+1]={id=p.id,name=p.dn or p.name or p.type,stats=p.sd or {}}
    end
  end
  local function try(stage,fn)
    local ok,res=pcall(fn)
    if ok then return res end
    out.errors[stage]=(out.errors[stage] or 0)+1
  end
  local function n(x)
    if type(x)=='number' and x==x and math.abs(x)<1e14 then return math.floor(x*1000+0.5)/1000 end
  end
  local elements={'Physical','Fire','Cold','Lightning','Chaos'}
  local function measure(o,detail)
    if not o then return end
    local hand=o.AverageHit and o or o.MainHand or o.OffHand or o
    local m={hit=n(hand.AverageHit),dps=n(o.CombinedDPS or o.TotalDPS),crit=n(hand.CritChance or o.CritChance),
      chance=n(hand.HitChance or o.HitChance),cost=n(o.ManaCost),life=n(o.Life),spirit=n(o.SpiritUnreserved),
      es=n(o.EnergyShield),fire=n(o.FireResist),cold=n(o.ColdResist),lightning=n(o.LightningResist)}
    for _,k in ipairs({'Int','Dex','Str'}) do
      if o[k] and o['Req'..k] and o[k]<o['Req'..k] then m.block=k..' short by '..math.ceil(o['Req'..k]-o[k]) end
    end
    if m.spirit and m.spirit<0 then m.block='Insufficient Spirit' end
    if detail then
      m.hand=hand==o.MainHand and 'Main hand' or hand==o.OffHand and 'Off hand' or nil
      m.normal,m.critical,m.min,m.max,m.critMax,m.critMin=0,0,0,0,0,0
      m.types={}
      for _,e in ipairs(elements) do
        local x,y=hand[e..'HitAverage'] or 0,hand[e..'CritAverage'] or 0
        m.normal=m.normal+x
        m.critical=m.critical+y
        m.min=m.min+(hand[e..'Min'] or 0)
        m.max=m.max+(hand[e..'Max'] or 0)
        m.critMax=m.critMax+(hand[e..'CritMax'] or 0)
        m.critMin=m.critMin+(hand[e..'CritMin'] or 0)
        local share=x+(y-x)*(m.crit or 0)/100
        if share>0 then m.types[e]=n(share) end
      end
      for _,key in ipairs({'normal','critical','min','max','critMax','critMin'}) do m[key]=n(m[key]) end
      if (m.crit or 0)<=0 then m.critical,m.critMax,m.critMin=nil,nil,nil end
    end
    return m
  end
  local baseline=measure(raw,true)
  out.base=baseline
  out.target=b.configTab.input.enemyIsBoss or b.configTab.defaultState.enemyIsBoss
  out.mainGroup=groupNo
  local function run(over,detail)
    out.tests=out.tests+1
    return measure(calc(over,false),detail)
  end
  local function rank(result)
    if baseline.hit and baseline.hit>0 then return result.hit or 0 end
    return result.dps or 0
  end
  local function improvement(list,info,result)
    if result and not result.block and rank(result)>rank(baseline)+0.0001 then
      info.after=result
      list[#list+1]=info
    end
  end

  for i,g in ipairs(groups) do
    if g.enabled~=false and g.gemList and g.gemList[1] then
      try('skills',function()
        local m=i==groupNo and baseline or run({mainSocketGroup=i},true)
        if m and ((m.hit or 0)>0 or (m.dps or 0)>0 or i==groupNo) then
          out.skills[#out.skills+1]={group=i,result=m}
        end
      end)
    end
  end
  local nodes={}
  for id,node in pairs(b.spec.nodes) do
    if node.path and not node.alloc and not node.ascendancyName and not node.unlockConstraint
      and #node.path>0 and #node.path<=4 and node.type~='ClassStart' and node.type~='AscendClassStart'
      and not (env.grantedPassives or {})[id] then nodes[#nodes+1]=node end
  end
  table.sort(nodes,function(x,y)
    if #x.path==#y.path then return x.id<y.id end
    return #x.path<#y.path
  end)
  for i,node in ipairs(nodes) do
    if i>140 then break end
    try('paths',function()
      local add,route={},{}
      for _,p in ipairs(node.path) do
        if p.ascendancyName or p.unlockConstraint or p.type=='ClassStart' then return end
        add[p]=true
        route[#route+1]={id=p.id,name=p.dn or p.name or 'Attribute'}
      end
      if route[1].id==node.id then for j=1,math.floor(#route/2) do
        route[j],route[#route-j+1]=route[#route-j+1],route[j]
      end end
      improvement(out.paths,{id=node.id,name=node.dn or node.name,route=route,points=#route},run({addNodes=add}))
    end)
  end

  -- Change one line on an isolated clone. Identical clones are a control for
  -- the parser, particularly important for item-granted skills and runes.
  local slots={}
  for key,s in pairs(b.itemsTab.slots) do
    if s.selItemId and not s.inactive and (not s.weaponSet or s.weaponSet==env.weaponSet)
      and b.itemsTab.items[s.selItemId] then slots[#slots+1]=key end
  end
  table.sort(slots)
  local function replace(slot,item)
    return run({repSlotName=slot,repItem=item})
  end
  local function matchControl(m)
    return m and math.abs(rank(m)-rank(baseline))<=math.max(0.005,rank(baseline)*0.0001)
  end
  local function inspect(slot)
    local item=b.itemsTab.items[b.itemsTab.slots[slot].selItemId]
    local source=item:BuildRaw()
    local function clone()
      local it=new("Item"):Item(source)
      it.id=item.id
      return it
    end
    local control=clone()
    if not matchControl(replace(slot,control)) then out.errors.control=(out.errors.control or 0)+1;return end
    for _,key in ipairs({'explicitModLines','implicitModLines','enchantModLines','runeModLines'}) do
      for i,line in ipairs(control[key] or {}) do
        if line.line and not line.extra and line.modList and not line.line:find('Grants Skill') then
          try('line',function()
            local it=clone()
            table.remove(it[key],i)
            it:BuildModList()
            local m=replace(slot,it)
            if m then out.lines[#out.lines+1]={slot=slot,line=line.line,without=m} end
          end)
        end
      end
    end
    if not item.affixes or item.corrupted or not item.itemLevel or item.itemLevel<=0
      or (item.rarity~='RARE' and item.rarity~='MAGIC' and item.rarity~='NORMAL') then return end
    -- Imported items lack reliable affix IDs. Exclude full items and
    -- already present line families even if their numerical roll differs.
    local existing={}
    local function shape(line)
      return line:gsub('%([%d%.%-]+%)','#'):gsub('[%d%.]+','#'):lower()
    end
    local explicit=item.explicitModLines or {}
    if #explicit >= (item.rarity=='MAGIC' and 2 or 6) then return end
    for _,line in ipairs(explicit) do
      if line.line then existing[shape(line.line)]=true end
    end
    local best={}
    for id,mod in pairs(item.affixes) do
      local line=mod[1]
      if (mod.type=='Prefix' or mod.type=='Suffix') and mod.group and mod.level and mod.level<=item.itemLevel
        and type(line)=='string' and not mod[2] and not existing[shape(line)] and item:GetModSpawnWeight(mod)>0
        and (line:find('Damage') or line:find('Critical') or line:find('Level of')
        or line:find('Cast Speed') or line:find('Attack Speed')) and (not best[mod.group] or best[mod.group].level<mod.level) then
        best[mod.group]=mod
      end
    end
    local ids={}
    for id in pairs(best) do ids[#ids+1]=id end
    table.sort(ids)
    for _,id in ipairs(ids) do
      if out.craftChecks and out.craftChecks>=60 then break end
      local mod=best[id]
      try('craft',function()
        local text=mod[1]:gsub('%((%-?[%d%.]+)%-(%-?[%d%.]+)%)','%2')
        if text:find('[{}\n]') then return end
        local candidate=new("Item"):Item(source:gsub('%s+$','')..'\n'..text)
        candidate.id=item.id
        if candidate.baseName~=item.baseName then return end
        out.craftChecks=(out.craftChecks or 0)+1
        improvement(out.craft,{slot=slot,affix=mod.type,level=mod.level,name=mod[1],example=text,weight=item:GetModSpawnWeight(mod)},replace(slot,candidate))
      end)
    end
  end
  for _,slot in ipairs(slots) do try('items',function() inspect(slot) end) end

  -- Preserve the socket count. An unlinked active gets a hypothetical first
  -- support, explicitly marked as requiring a socket in the consumer.
  local function supports()
    local gems=group.gemList
    local options,all={},{}
    for id,g in pairs(b.data.gems) do
      local effect=g.grantedEffect
      if effect and effect.support and not effect.legacy and not effect.fromItem and not effect.fromTree
        and not effect.isLineage and effect.levels and effect.levels[1] and g.name
        and (effect.levels[1].levelRequirement or 1)<=b.characterLevel
        and calcLib.canGrantedEffectSupportActiveSkill(effect,active) then all[#all+1]=g end
    end
    table.sort(all,function(x,y) return x.name<y.name end)
    for i,gem in ipairs(gems) do
      if gem.gemData and gem.gemData.grantedEffect.support and gem.enabled~=false then
        options[#options+1]=i
        gem.enabled=false
        local m=try('link',function() return run(nil) end)
        gem.enabled=true
        if m then out.supports[#out.supports+1]={name=gem.gemData.name,without=m,index=i} end
      end
    end
    if #options==0 then options[1]=#gems+1 end
    local function sharesFamily(x,y)
      if x==y or x.name==y.name then return true end
      for _,a in ipairs(x.grantedEffect.gemFamily or {}) do
        for _,v in ipairs(y.grantedEffect.gemFamily or {}) do if a==v then return true end end
      end
    end
    for _,g in ipairs(all) do
      for _,idx in ipairs(options) do
        if (out.gemChecks or 0)>=240 then return end
        local allowed=true
        for j,gem in ipairs(gems) do
          if gem.gemData and (gem.gemData.name==g.name or (j~=idx and sharesFamily(gem.gemData,g))) then allowed=false end
        end
        if allowed then
          local old=gems[idx]
          out.gemChecks=(out.gemChecks or 0)+1
          gems[idx]={gemData=g,level=1,quality=0,count=1,enabled=true,enableGlobal1=true,enableGlobal2=true,
            gemId=g.id,nameSpec=g.name,skillId=g.grantedEffectId}
          local m=try('gems',function() return run(nil) end)
          gems[idx]=old
          improvement(out.supports,{name=g.name,replaces=old and old.gemData.name or nil,index=idx,needsSocket=not old},m)
        end
      end
    end
  end
  try('supportScan',supports)
  local function uniques()
    -- Headless PoB yields between item types. Let its own loader finish
    -- before ranking, otherwise the available slots depend on startup order.
    for _=1,512 do
      if not main.uniqueDB.loading then break end
      assert(main.onFrameFuncs.LoadItems, 'Unique catalogue unavailable')()
    end
    assert(not main.uniqueDB.loading, 'Incomplete unique catalogue')
    local all={}
    for _,it in pairs(main.uniqueDB.list) do
      if it.title and it.base and it.requirements and (it.requirements.level or 0)<=b.characterLevel
        and not it.legacy and not it.unreleased and (it.type=='Ring' or it.type=='Amulet' or it.type=='Belt' or it.type=='Gloves'
        or it.type=='Helmet' or it.type=='Body Armour' or it.type=='Boots' or it.base.weapon or it.type=='Shield' or it.type=='Focus' or it.type=='Quiver') then
        all[#all+1]=it
      end
    end
    table.sort(all,function(x,y) return x.title<y.title end)
    for _,it in ipairs(all) do
      for _,slot in ipairs(slots) do
        if (out.uniqueChecks or 0)>=270 then return end
        local current=b.itemsTab.items[b.itemsTab.slots[slot].selItemId]
        if current.type==it.type and current.title~=it.title and not (group.source and group.slot==slot)
          and b.itemsTab:IsItemValidForSlot(it,slot) then
          try('unique',function()
            local copy=new("Item"):Item(it:BuildRaw())
            copy.id=current.id
            out.uniqueChecks=(out.uniqueChecks or 0)+1
            improvement(out.uniques,{slot=slot,name=it.title,base=it.baseName,level=it.requirements.level or 0},replace(slot,copy))
          end)
        end
      end
    end
  end
  try('uniqueScan',uniques)
  -- Change enemy configuration last. This disposable process is discarded.
  try('boss',function()
    b.configTab.input.enemyIsBoss='Boss'
    refresh(b)
    local _,boss=b.calcsTab:GetMiscCalculator()
    if b.mainSocketGroup==groupNo then out.boss=measure(boss,true) end
  end)
  return out
end
