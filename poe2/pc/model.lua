-- Loaded exclusively by Exile Ledger's isolated headless PoB. Never sends a build to live PoB.
return function(ops,util)
  util.check(POBAI_MODE=='headless' and os.getenv('EXILE_ENGINE')=='isolated','ISOLATION_REQUIRED','Use an isolated engine.')
  local function nodeKind(n)
    if n.type=='ClassStart' or n.type=='AscendClassStart' then return 'start' end
    if n.ascendancyName then return 'ascendancy' end
    if n.isAttribute then return 'attribute' end
    return string.lower(n.type or 'normal')
  end
  local function describe(n)
    return {id=n.id, name=n.dn or n.name or n.type, stats=n.sd or {},type=nodeKind(n),
      x=math.floor(n.x or 0),y=math.floor(n.y or 0),links=n.linkedId or {}}
  end
  local function treeFor(args)
    if args.tree then
      util.check(treeVersions[args.tree],'NO_TREE','Unknown PoB tree version.')
      -- One isolated process per calculation. The native importer always uses latestTreeVersion.
      POBAI_MAIN:LoadTree(args.tree)
      latestTreeVersion=args.tree
    end
  end
  ops['exile.catalog']=function(args)
    treeFor(args)
    ops['build.new']({name='Atlas',discard=true})
    local b=util.build()
    local nodes,gems,seen={},{},{}
    for _,n in pairs(b.spec.nodes) do
      if n.type~='OnlyImage' and n.x and n.y and n.id then nodes[#nodes+1]=describe(n) end
    end
    for _,g in pairs(b.data.gems) do
      if g.name and g.grantedEffect and not g.grantedEffect.support and not seen[g.name] then
        seen[g.name]=true
        gems[#gems+1]=g.name
      end
    end
    table.sort(nodes,function(a,b)return a.id<b.id end)
    table.sort(gems)
    return {nodes=nodes,gems=gems,tree=b.spec.treeVersion}
  end
  local function refresh(b)
    b.configTab:BuildModList()
    b.configTab:UpdateControls()
    util.waitFrame(2)
    util.recalc(b)
  end
  local function report(b)
    local out=ops.summary(b)
    out.notices={}
    for _,line in ipairs(b.controls.warnings.lines or {}) do
      if type(line)=='string' then out.notices[#out.notices+1]=line end
    end
    out.skills=ops['skills.list']({}).groups
    local items=ops['items.list']({})
    out.weaponSet=items.weaponSet
    out.items={}
    local function add(entry)
      if entry.itemId then
        local item=ops['items.show']({item=tostring(entry.itemId)})
        item.slot=entry.slot or ('Jewel '..entry.node)
        item.active=entry.active
        out.items[#out.items+1]=item
      end
    end
    for _,s in ipairs(items.equipped) do add(s) end
    for _,s in ipairs(items.treeJewels) do add(s) end
    out.nodes={}
    for id,n in pairs(b.spec.allocNodes) do
      if n.type~='ClassStart' and n.type~='AscendClassStart' then
        local detail=describe(n)
        detail.set=n.allocMode
        out.nodes[#out.nodes+1]=detail
      end
    end
    table.sort(out.nodes,function(a,b)return a.id<b.id end)
    out.penalty=b.configTab.input.resistancePenalty
    out.act=b.Act
    out.quests={}
    for _,q in ipairs(b.data.questRewards) do
      local key='quest'..q.Description..q.Area..q.Info
      local choice=b.configTab.input[key]
      if q.useConfig and choice and choice~='None' then
        out.quests[#out.quests+1]=q.Info..' · '..(q.Stat or tostring(choice))
      end
    end
    return out
  end

  -- Dedicated correction follows the verified flag only. A real tree allocation always takes priority.
  local function import(b,c)
    local tab=b.importTab
    tab.lastLeague=c.league
    for _,k in ipairs({'charImportTreeClearJewels','charImportItemsClearItems','charImportItemsClearSkills','charImportItemsIgnoreWeaponSwap'}) do
      if tab.controls[k] then tab.controls[k].state=k~='charImportItemsIgnoreWeaponSwap' end
    end
    tab:ImportPassiveTreeAndJewels(c)
    tab:ImportItemsAndSkills(c)
    local quest={}
    for _,raw in ipairs(c.passives.hashes) do
      local id=tonumber(raw)
      if not b.spec.nodes[id] and id==34570 then
        local key='questAct 1ClearfellBeira'
        util.check(b.configTab.varControls[key] and b.configTab.defaultState[key]==true,
          'IMPORT_REWARD','Required Beira control missing.')
        b.configTab.input[key]=true
        quest[#quest+1]=id
      else
        util.check(b.spec.allocNodes[id],'IMPORT_PASSIVE','Missing allocated passive '..tostring(id))
      end
    end
    for set,nodes in pairs(c.passives.specialisations or {}) do
      for _,raw in ipairs(nodes) do
        local n=b.spec.allocNodes[tonumber(raw)]
        util.check(n and n.allocMode==tonumber(set:match('^set(%d)')),'IMPORT_SPECIALISATION','Weapon set passive missing.')
      end
    end
    -- PoB 0.26.0 EstimatePlayerProgress formats Act as text. Re-evaluate separately for each character.
    b:EstimatePlayerProgress()
    local act=tonumber(tostring(b.Act):match('^Act ([1-6])$')) or tonumber(b.Act)
    if act and act>=1 and act<=6 then b.configTab.input.resistancePenalty=(1-act)*10 end
    refresh(b)
    for _,batch in ipairs({c.equipment,c.jewels}) do
      for _,item in ipairs(batch) do
        local found=false
        for _,other in pairs(b.itemsTab.items) do
          if item.id and item.id==other.uniqueID and other.base then found=true break end
        end
        if item.inventoryId=='Chakra' then
          local s=b.itemsTab.runeSlotOrder and b.itemsTab.runeSlotOrder[(item.x or -1)+1]
          found=s and b.itemsTab.activeItemSet[s] and b.itemsTab.activeItemSet[s].runeName==item.baseType
        end
        util.check(found,'IMPORT_ITEM','Missing '..tostring(item.baseType))
      end
    end
    local out=report(b)
    out.questFlags=quest
    out.xml=ops['build.xml']({}).xml
    return out
  end
  ops['exile.model']=function(args)
    treeFor(args)
    ops['build.new']({name=args.character.name,discard=true})
    return import(util.build(),args.character)
  end
  ops['exile.lab']=function(args)
    treeFor(args)
    ops['build.load']({xml=args.xml,discard=true,name='Build Lab'})
    local b=util.build()
    refresh(b)
    if args.analysis then
      return dofile(POBAI_ADAPTER..'/ops/exile-insight.lua')(b,args,refresh)
    end
    local before=report(b)
    local change=args.change
    if not change then return before end
    if change.kind=='passive' then
      local n=b.spec.nodes[change.node]
      util.check(n and n.type~='ClassStart' and n.type~='AscendClassStart','NOT_ALLOWED','Choose an ordinary tree node.')
      if change.remove then
        local removed=ops['tree.deallocate']({node=tostring(change.node)}).removed
        util.check(#removed==1,'DEPENDANTS','Removing this node also removes dependent nodes.')
      else
        util.check(not n.alloc and n.path and #n.path==1,'NO_PATH','Choose an adjacent unallocated node.')
        ops['tree.allocate']({node=tostring(change.node)})
      end
      util.check((not not b.spec.allocNodes[change.node])~=change.remove,'NOT_ALLOWED','Allocation did not change.')
    elseif change.kind=='skill' then
      local group=before.skills[change.group]
      util.check(group and not group.source and group.gems[1] and not group.gems[1].support,'GRANTED','Choose a socketed skill.')
      -- Hold the active group constant on both sides instead of comparing unrelated spells.
      ops['skills.main']({group=change.group})
      refresh(b)
      before=report(b)
      ops['gems.set']({group=change.group,index=1,gem=change.gem,level=group.gems[1].level})
      ops['skills.main']({group=change.group})
    elseif change.kind=='item' then
      main.defaultItemQuality=util.new('Item',change.text).quality or 0
      local result=ops['items.add']({text=change.text,equip=change.slot})
      local dest=b.itemsTab.slots[change.slot]
      util.check(dest and dest.selItemId==result.id,'BAD_SLOT','Item was not equipped.')
    else util.fail('BAD_CHANGE','Unknown experiment.') end
    refresh(b)
    return {before=before,after=report(b)}
  end
end
