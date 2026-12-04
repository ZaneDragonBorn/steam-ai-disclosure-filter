local millennium = require("millennium")
local logger = require("logger")

-- Steam Library source hooks, observed in steamui/sp.js in November 2026.
-- Match semantic member names, not module IDs/CSS hashes. Missing hooks leave Steam unchanged.
-- AppFilter remains responsible for Steam's native rules, sorting, virtualization and collections.
-- The self macro indexes window.PLUGIN_LIST, which Steam can use before Millennium initializes it.
local library_patches = {
    { file = [[sp\.js]],
      find = [[m_filterSpec=void 0;constructor\([\w$]+\)\{\(0,[\w$]+\.[\w$]+\)\(this\),[^{}]{0,800}this\.m_filterSpec=\{]],
      transforms = {{
        match = [[(m_filterSpec=void 0;constructor\(([\w$]+)\)\{\(0,([\w$]+)\.[\w$]+\)\(this\),[^{}]{0,800}this\.m_filterSpec=)\{]],
        replace = [[\1{...((window.PLUGIN_LIST && #{{self}})?.library?.restoreSpec(\2,fn=>\3.XI(fn)(),()=>\3.sH?.box?.(0))??{_aiDisclosureMode:\2?._aiDisclosureMode,_aiOnlyCategories:Array.isArray(\2?._aiOnlyCategories)?\2._aiOnlyCategories.slice(0,6):[],_aiDisclosureRevision:0}),]],
      }},
    },
    { file = [[sp\.js]], find = [[Matches\([\w$]+\)\{return this\.MatchesImpl\([\w$]+\)\}]],
      transforms = {{ match = [[Matches\(([\w$]+)\)\{return this\.MatchesImpl\([\w$]+\)\}]],
        replace = [[Matches(\1){return this.MatchesImpl(\1)&&((window.PLUGIN_LIST && #{{self}})?.library?.matches(this,\1)??true)}]], }},
    },
    { file = [[sp\.js]], find = [[MatchesScored\([\w$]+\)\{return this\.MatchesScoredImpl\([\w$]+\)\}]],
      transforms = {{ match = [[MatchesScored\(([\w$]+)\)\{return this\.MatchesScoredImpl\([\w$]+\)\}]],
        replace = [[MatchesScored(\1){const aifScore=this.MatchesScoredImpl(\1);return aifScore&&!((window.PLUGIN_LIST && #{{self}})?.library?.matches(this,\1,true)??true)?0:aifScore}]], }},
    },
    { file = [[sp\.js]], find = [[get bIsEmpty\(\)\{return this\.searchText\.length]],
      transforms = {{ match = [[get bIsEmpty\(\)\{return]],
        replace = [[get bIsEmpty(){return ((window.PLUGIN_LIST && #{{self}})?.library?.isEmpty(this)??true)&&]], }},
    },
    { file = [[sp\.js]], find = [[Reset\(\)\{this\.m_filterSpec\.strSearchText=]],
      transforms = {{ match = [[Reset\(\)\{]],
        replace = [[Reset(){(window.PLUGIN_LIST && #{{self}})?.library?.reset(this);]], }},
    },
    { file = [[sp\.js]], find = [[ToStorageFormat\(\)\{return\(0,[\w$]+\.[\w$]+\)\(this\.m_filterSpec\)\}]],
      transforms = {{ match = [[ToStorageFormat\(\)\{return(\(0,[\w$]+\.[\w$]+\)\(this\.m_filterSpec\))\}]],
        replace = [[ToStorageFormat(){return (window.PLUGIN_LIST && #{{self}})?.library?.storedSpec(\1)??\1}]], }},
    },
    { file = [[sp\.js]], find = [[className:[\w$]+\(\)\.FilterArea,children:\[]],
      transforms = {{ match = [[(className:([\w$]+)\(\)\.FilterArea,children:\[)]],
        replace = [[\1((window.PLUGIN_LIST && #{{self}})?.library?.Filters({filter:this.props.appFilter,onChange:this.props.fnOnChange,classes:\2()})),]], }},
    },
    { file = [[sp\.js]], find = [[className:[\w$]+\(\)\.HeaderFeatures,children:this\.GetAppsCollectionList\([\w$]+\)]],
      transforms = {{ match = [[(className:([\w$]+)\(\)\.HeaderFeatures,)children:this\.GetAppsCollectionList\(([\w$]+)\)]],
        replace = [[\1 children:[...this.GetAppsCollectionList(\3),(window.PLUGIN_LIST && #{{self}})?.library?.Tag({appId:\3.appid,collectionClass:\2().InCollection})] ]] , }},
    },
    { file = [[sp\.js]],
      find = [[\(0,[\w$]+\.jsx\)\([\w$]+\.[\w$]+,\{overview:[\w$]+,details:[\w$]+,workshopVisible:[\w$]+,marketPresence:[\w$]+\.[\w$]+\.BHasMarketPresence\([\w$]+\)\}\)]],
      transforms = {{
        match = [[(\(0,[\w$]+\.jsx\)\([\w$]+\.[\w$]+,\{overview:([\w$]+),details:[\w$]+,workshopVisible:[\w$]+,marketPresence:[\w$]+\.[\w$]+\.BHasMarketPresence\([\w$]+\)\}\))]],
        replace = [[\1,(window.PLUGIN_LIST && #{{self}})?.library?.Banner({appId:\2.appid})]],
      }},
    },
    { file = [[sp\.js]], find = [[className:[\w$]+\(\)\.ConciseContainer[\s\S]{0,1800}className:[\w$]+\(\)\.GameDescription,children:[\w$]+]],
      transforms = {{ match = [[(className:[\w$]+\(\)\.GameDescription,children:)([\w$]+)]],
        replace = [[\1[\2,(window.PLUGIN_LIST && #{{self}})?.library?.GameDetails({appId:this.props.overview.appid})] ]] , }},
    },
    { file = [[sp\.js]], find = [[this\.props\.fnRenderBlurb&&this\.props\.fnRenderBlurb\(\)]],
      transforms = {{ match = [[(this\.props\.fnRenderBlurb&&this\.props\.fnRenderBlurb\(\))]],
        replace = [[\1,(window.PLUGIN_LIST && #{{self}})?.library?.Flyout({appId:this.props.appid})]], }},
    },
    { file = [[sp\.js]], find = [[GetAllSelectedOptions\(\)\{[\s\S]{0,2400}GetTagsString\(\)]],
      transforms = {{ match = [[,([\w$]+)\}GetTagsString\(\)]],
        replace = [[,((window.PLUGIN_LIST && #{{self}})?.library?.selectedOptions(this,\1)??\1)}GetTagsString()]], }},
    },
    { file = [[sp\.js]], find = [[this\.GetAllSelectedOptions\(\)\.map\([\w$]+=>[\w$]+\.option\)]],
      transforms = {{ match = [[(this\.GetAllSelectedOptions\(\))\.map]],
        replace = [[\1.filter(option=>option.eGroup!==4278598&&option.eGroup!==4278600).map]], }},
    },
    { file = [[sp\.js]], find = [[SelectOption\([\w$]+,[\w$]+,[\w$]+\)\{let [\w$]+=this\.m_filterSpec]],
      transforms = {{ match = [[(SelectOption\(([\w$]+),([\w$]+),[\w$]+\)\{)]],
        replace = [[\1 if(\2===4278600){(window.PLUGIN_LIST && #{{self}})?.library?.toggleCategory(this,\3);return}if(\2===4278598){if(\3===0)(window.PLUGIN_LIST && #{{self}})?.library?.reset(this);else (window.PLUGIN_LIST && #{{self}})?.library?.removePhrase(\3);return}]], }},
    },
    { file = [[sp\.js]], find = [[GetToolTipText\(\)\{[\s\S]{0,2800}get bIsEmpty\(\)]],
      transforms = {{ match = [[,([\w$]+)\}get bIsEmpty\(\)]],
        replace = [[,((window.PLUGIN_LIST && #{{self}})?.library?.tooltip(this,\1)??\1)}get bIsEmpty()]], }},
    },
    { file = [[sp\.js]], find = [[\(0,[\w$]+\.jsxs\)\("div",\{className:[\w$]+\(\)\.Container,children:\[this\.props\.bShowHeader]],
      transforms = {{ match = [[(\(0,[\w$]+\.jsxs\)\()"div",\{className:([\w$]+)\(\)\.Container,children:]],
        replace = [[\1((window.PLUGIN_LIST && #{{self}})?.library?.Menu??"div"),{className:\2().Container,filter:this.props.appFilter,classes:\2(),style:{maxHeight:"calc(100vh - 240px)",overflowY:"auto"},children:]], }},
    },
    { file = [[sp\.js]], find = [["#Library_SortBySteamReview"\)\}\}function [\w$]+\(\)\{return\[[\w$.,]+\]\.map\([\w$]+=>\(\{data:[\w$]+,label:[\w$]+\([\w$]+\)\}\)\)\}]],
      transforms = {{ match = [[(function [\w$]+\(\)\{return)(\[[\w$.,]+\]\.map\([\w$]+=>\(\{data:[\w$]+,label:[\w$]+\([\w$]+\)\}\)\))]],
        replace = [[\1((window.PLUGIN_LIST && #{{self}})?.library?.sortOptions(\2)??\2)]], }},
    },
    { file = [[sp\.js]], find = [[function [\w$]+\([\w$]+\)\{switch\([\w$]+\)\{case [\w$]+\.eL:return\(0,[\w$]+\.we\)\("#Library_SortByAlphabetical"\)]],
      transforms = {{ match = [[(function [\w$]+\(([\w$]+)\)\{)switch]],
        replace = [[\1 if(\2===4278599)return "AI Usage";switch]], }},
    },
    { file = [[sp\.js]], find = [[function [\w$]+\([\w$]+\)\{let [\w$]+;if\([\s\S]{0,650}return\([\w$]+,[\w$]+\)=>[\w$]+&&[\w$]+\([\w$]+,[\w$]+\)\|\|[\w$]+\.tw\.CompareSortAs\([\w$]+,[\w$]+\)\}]],
      transforms = {{ match = [[(function [\w$]+\(([\w$]+)\)\{[\s\S]{0,650})return(\([\w$]+,[\w$]+\)=>[\w$]+&&[\w$]+\([\w$]+,[\w$]+\)\|\|[\w$]+\.tw\.CompareSortAs\([\w$]+,[\w$]+\))]],
        replace = [[\1 return (window.PLUGIN_LIST && #{{self}})?.library?.sortComparator(\2,\3)??(\3)]], }},
    },
    { file = [[sp\.js]], find = [[function [\w$]+\([\w$]+,[\w$]+\)\{switch\([\w$]+\)\{case [\w$]+\.eL:return"";case [\w$]+\.TB:return"";]],
      transforms = {{ match = [[(function [\w$]+\(([\w$]+),([\w$]+)\)\{)switch]],
        replace = [[\1 if(\3===4278599)return (window.PLUGIN_LIST && #{{self}})?.library?.sortSection(\2)??"";switch]], }},
    },

}

-- Remove only the selected shared phrase; native Library filters remain untouched.
---@ffi
---@param phrase string
---@return string[]
function removeLibraryPhrase(phrase)
    local current = millennium.config.get("phrases") or {}
    local updated = {}
    if type(current) ~= "table" then current = {} end
    for index, value in ipairs(current) do
        if index > 30 then break end
        if type(value) == "string" and value ~= phrase then updated[#updated + 1] = value end
    end
    if type(phrase) == "string" and #phrase <= 480 then millennium.config.set("phrases", updated) end
    return updated
end

local function bounded_number(value, maximum)
    if type(value) ~= "number" or value ~= value or value <= 0 then return 0 end
    return math.min(value, maximum)
end

local function validated_app(app)
    if type(app) ~= "table" or type(app.appId) ~= "number" or app.appId <= 0
        or app.appId > 4294967295 or app.appId ~= math.floor(app.appId)
        or type(app.title) ~= "string" or type(app.notes) ~= "string" then return nil end
    return {
        appId = app.appId, title = app.title:sub(1, 200), notes = app.notes:sub(1, 10000),
        hidden = app.hidden == true,
        reviewCount = bounded_number(app.reviewCount, 4294967295),
        percentPositive = bounded_number(app.percentPositive, 100),
    }
end

-- Config notifications do not reliably reach every already-open Store webview.
-- Reuse the backend lease for a small local policy snapshot (no history/HTTP).
---@ffi
---@return table
function filterState()
    local policy = {}
    for _, key in ipairs({"defaultMode", "discoveryMode", "wishlistMode", "storeCategories", "wishlistCategories", "libraryMode", "libraryPageDisplay", "libraryFlyoutTags", "preserveWishlist", "preserveOwned", "autoFillSearch", "showAITags", "showStoreDisclosure", "allowedApps", "phrases", "customFilters", "filterOrder", "debug"}) do
        policy[key] = millennium.config.get(key)
    end
    return policy
end

-- Merge in the backend so different store views cannot overwrite each other's history.
---@ffi
---@param incoming table
---@return boolean
function recordDetected(incoming)
    if type(incoming) ~= "table" or #incoming > 300 then return false end
    local by_id = {}
    local existing = millennium.config.get("detectedApps") or {}
    if type(existing) == "table" then
        for index, app in ipairs(existing) do
            if index > 300 then break end
            local valid = validated_app(app)
            if valid then by_id[valid.appId] = valid end
        end
    end
    for _, app in ipairs(incoming) do
        local valid = validated_app(app)
        if valid then
            local old = by_id[valid.appId]
            valid.hidden = valid.hidden or (old and old.hidden == true) or false
            by_id[valid.appId] = valid
        end
    end
    local apps = {}
    for _, app in pairs(by_id) do apps[#apps + 1] = app end
    table.sort(apps, function(a, b) return (a.reviewCount or 0) > (b.reviewCount or 0) end)
    while #apps > 300 do table.remove(apps) end
    return millennium.config.set("detectedApps", apps)
end

local function on_load()
    millennium.config.delete("_libraryHookCount")
    if millennium.config.get("defaultMode") == nil then
        millennium.config.set("defaultMode", millennium.config.get("mode") or "off")
    end
    if millennium.config.get("debug") == nil then millennium.config.set("debug", false) end
    if millennium.config.get("discoveryMode") == nil then millennium.config.set("discoveryMode", "off") end
    if millennium.config.get("wishlistMode") == nil then millennium.config.set("wishlistMode", "off") end
    if millennium.config.get("libraryMode") == nil then millennium.config.set("libraryMode", "off") end
    if millennium.config.get("libraryPageDisplay") == nil then millennium.config.set("libraryPageDisplay", "banner") end
    if millennium.config.get("libraryFlyoutTags") == nil then millennium.config.set("libraryFlyoutTags", true) end
    if millennium.config.get("preserveWishlist") == nil then millennium.config.set("preserveWishlist", true) end
    if millennium.config.get("preserveOwned") == nil then millennium.config.set("preserveOwned", false) end
    if millennium.config.get("showAITags") == nil then millennium.config.set("showAITags", true) end
    if millennium.config.get("showStoreDisclosure") == nil then millennium.config.set("showStoreDisclosure", true) end
    -- Retired temporary-reveal state must never suppress Hide Disclosed.
    millennium.config.delete("revealUntil")
    millennium.config.delete("_listingDiagnostic")
    logger:info("AI Disclosure Filter loaded")
    millennium.ready()
end
return {patches=library_patches, on_load=on_load, on_unload=function() logger:info("AI Disclosure Filter unloaded") end}
