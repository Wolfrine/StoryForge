-- Read-only PoB extension. All GGG requests stay inside PoB's own sign-in and limiter.
-- No UI switches, character selections, file paths, build mutation, trade calls or account secrets.
return function(ops, util)
  local json = require('dkjson')
  local roster, validUntil = {}, 0
  local function fetch(which, name)
    local api = util.check(POBAI_MAIN.api, 'NO_ACCOUNT', 'Open a signed-in PoB2 build.')
    local ready, body, problem
    local function complete(value, err, renewed)
      if renewed and not err then api:UpdateMain() end
      body, problem, ready = value, err, true
    end
    if which == 'profile' then
      util.onMain(api.DownloadWithRefresh,api,'/profile',function(response,err,renewed)
        complete(response and response.body,err,renewed)
      end)
    elseif which == 'list' then
      util.onMain(api.DownloadCharacterList,api,'poe2',complete)
    else
      util.onMain(api.DownloadCharacter,api,'poe2',name,complete)
    end
    local untilAt = GetTime()+55000
    while not ready and GetTime()<untilAt do util.waitFrame() end
    util.check(ready,'TIMEOUT','PoB source timeout.')
    if problem then
      if tostring(problem):find('429',1,true) then
        util.fail('RATE_LIMITED','Waiting for GGG.',{retryAt=tonumber(body) or os.time()+120})
      end
      if problem==api.ERROR_NO_AUTH or tostring(problem):find('401',1,true) then
        util.fail('NOT_SIGNED_IN','Authorize Path of Exile in PoB2.')
      end
      util.fail('SOURCE_UNAVAILABLE','PoB source unavailable.')
    end
    local data = type(body)=='string' and json.decode(body)
    util.check(type(data)=='table','SOURCE_INVALID','Missing response.')
    return data
  end
  ops['exile.roster'] = function()
    roster, validUntil = {}, 0
    local profile=fetch('profile')
    local owner=pobai_read_file(POBAI_ADAPTER..'/ops/exile-owner.sha1')
    util.check(owner and type(profile.name)=='string' and common.sha1(profile.name:lower())==owner,
      'WRONG_ACCOUNT','The linked account did not match the owner.')
    local chars=fetch('list').characters
    util.check(type(chars)=='table','ROSTER_MISSING','Roster unavailable.')
    local records={}
    for _,v in ipairs(chars) do
      util.check(v.name and v.id and v.league and v.class and v.level and not roster[v.name],
        'INCOMPLETE_ROSTER','Missing or ambiguous character.')
      roster[v.name]=v.id
      records[#records+1]={name=v.name,id=v.id,league=v.league,class=v.class,level=v.level}
    end
    validUntil=os.time()+1800
    return {ownerVerified=true,characters=records}
  end
  ops['exile.snapshot'] = function(args)
    util.check(os.time()<=validUntil and roster[args.name] and roster[args.name]==args.id,
      'ROSTER_CHANGED','Roster verification required.')
    local c=fetch('character',args.name).character
    util.check(type(c)=='table' and c.name==args.name and c.id==args.id,
      'IDENTITY_CHANGED','Character identity changed.')
    util.check(c.passives and c.passives.hashes and c.equipment and c.skills and c.jewels and c.league and c.class and c.level,
      'INCOMPLETE_CHARACTER','Character data incomplete.')
    return {name=c.name,level=c.level,class=c.class,league=c.league,passives=c.passives,
      equipment=c.equipment,skills=c.skills,jewels=c.jewels,experience=c.experience}
  end
end
