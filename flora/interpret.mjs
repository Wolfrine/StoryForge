import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {createHash} from 'node:crypto'
import {runtime} from './runtime.mjs'

// Cleveland Museum of Art accession records reviewed for visual relevance.
// Only the local CC0 catalogue participates. Studio text never becomes a web query.
const reviewed=new Set([
  93160,115635,146148,105793,137316,144631,93945,100880,104637,112481,163634,117780,
  127889,148039,161699,173164,294203,444766,108042,148317,164834,131673,134072,148698,
  173181,120225,540491,131335,149958,152419,132015,147906,148774,153663,126086,145426,
  152490,152495,159739,124335,126686,128861,687266,106968,140338,144648,130496,150710,
  160880,543409,142478,143751,148696,152438,123364,132048,679368,86399,152550,79573,
  86106,95097,140309,151970,100953,103244,103360,122732,153597,108957,109590,142659,
  152825,157083,143477,103266,160136,171408,157548,711648,135333,149612,156897,159285,
  399967,143602,146712,149097,150986,170140,359246,142640,143776,149955,161326,
  114506,115067,120461,130391,132840,132875,133041,136510,139893,140096,142728,142731,
  142732,142734,142737,144595,154136,154193,155385,155624,157153,522611,678537,679346,680130
])
const dir=join(runtime,'discovery')
const digest=b=>createHash('sha256').update(b).digest('hex')
export async function collection(){
  const rows=JSON.parse(await readFile(join(dir,'candidates.json'),'utf8'))
  const images=[]
  for(const row of rows){
    if(!reviewed.has(row.id)||row.license!=='CC0'||!/^[a-f0-9]{64}$/.test(row.hash)||
       !/^https:\/\/www\.clevelandart\.org\/art\/[\w.-]+$/.test(row.url))continue
    try{
      const bytes=await readFile(join(dir,row.hash+'.webp'))
      if(digest(bytes)===row.hash)images.push({...row,group:row.group==='botanical'?'plant':row.group,bytes})
    }catch(e){if(e.code!=='ENOENT')throw e}
  }
  return images
}

// Spatial problems, not finished designs. Each has a different distribution of weight,
// direction of travel, view through the work and material operation.
const forms=[
 ['rift','Two unequal low banks. A tapering gap turns away from the viewer. One close encounter across it.', 'cliffs rocks geometric pleated'],
 ['release','A narrow upright core progressively sheds its outer skin to the rear. Focus at the last attachment.', 'waterfall bamboo woven'],
 ['tide','A high breaking crest doubles down over an empty trough. A short cross-current below.', 'waves rapids grasses'],
 ['parallax','Two offset ranks on separate feet almost coincide from the front. A missing interval reveals the rear rank.', 'screen reeds bridge'],
 ['vault','Compact, off-centre hollow with a finely worked inner lip. A sudden exit through one wall.', 'basket lace lotus'],
 ['drift','Several small grounded islands diminish into depth. One restless oblique line moves against them.', 'rocks irises mist'],
 ['inversion','Broad overhanging shoulder above a narrow shaded waist. A short downward fringe gathers at one end.', 'waterfall woven pine trees'],
 ['horizon','Long low interrupted ledge on a receding diagonal, with a single rising inflection well away from its ends.', 'sunset mountains bridge'],
 ['wedge','An ascending wedge made of steps of increasing depth. Cut a fine light slit across the grain.', 'pleated cliffs rain'],
 ['seam','A dense narrow fold-back spine divides two very different open wings, one edge-on. Concentrate detail inside the seam.', 'quilt bamboo lace'],
 ['interval','Widely separated unequal uprights, one cut short, a charged emptiness above a small foreground event.', 'plum blossoms pine trees reeds'],
 ['undertow','A low forward tongue pulled out from under a tilted, perforated canopy. The strongest colour is underneath.', 'grasses basket waves']
]
const folds=[
 'Two-stage return folds in broad leaves, tuck only the tips. Set the pale reverses against a shaded interior.',
 'Accordion one short section of a pliable blade along its parallel fibres. Let the ends open unevenly.',
 'Use overlapping pockets from singly folded leaves of graduated widths. Interrupt the scale with one opened pocket.',
 'Turn one edge under at varying depths. Let alternating ridges of glossy face and matt reverse shape the shadow.',
 'Fold paired blades back at different heights, slide one tip into a neighbouring fold and reveal the joins.',
 'Stagger shallow pleats across separate leaves. The folds deepen from front to rear, with the last one releasing.'
]
const heat=[
 'Heat shimmer. Misalign very fine upright lines in depth above a single point of orange.',
 'Parched ground. Use a dry fissured texture, interrupt it with a low live orange flash.',
 'Afterimage. Place an orange bud well behind its stronger forward echo, separated by still air.',
 'A hot crosswind. Let three unequal dry tips rake past a sheltered orange accent.',
 'Heat escaping through a seam. Expose only part of a small intense bloom through the gap.',
 'Sun glare. A small translucent orange plane almost disappears edge-on, then flares from the side.'
]
const lenses={
 plant:'how the plant changes direction at a joint, the ratio of stem to bloom or the progression from bud to open space. Translate only the relationship into permitted materials',
 space:'the depth, occlusion and shape of the opening between masses',
 craft:'the construction rhythm, seam or change in density',
 light:'the location and proportion of the strongest contrast'
}
export function creative(job){
  return job.kind==='generate'||(job.kind==='edit'&&job.prompt.startsWith('Explore a different silhouette and negative space.'))||
    (job.kind==='reason'&&!job.asset&&!job.workId)
}
const choose=(options,seed)=>options[parseInt(digest(seed).slice(0,8),16)%options.length]
export function plan(job,competition,library,previous,seed){
  const words=[competition?.title,competition?.direction,job.prompt].join(' ').toLowerCase()
  const folded=job.competitionId==='wafa20'&&/fold/i.test(competition?.title||'')
  const hot=job.competitionId==='wafa8'&&/scorch/i.test(competition?.title||'')
  const recent=previous.slice(-7)
  const available=forms.filter(([name])=>!recent.some(p=>p.form===name))
  const preferred=available.filter(([, ,tags])=>tags.split(' ').some(tag=>words.includes(tag))||
    (folded&&/pleated|woven|screen|basket|lace|waves/.test(tags))||
    (hot&&/reeds|sunset|pine trees|rain|grasses/.test(tags)))
  const [form,space,tags]=choose(preferred.length?preferred:available,seed)
  const method=choose([0,1,2,3,4,5].filter(n=>!recent.slice(-5).some(p=>p.method===n)),seed+'method')
  const theme=folded?folds[method]:hot?heat[method]:''
  const search=words+' '+tags+' '+theme.toLowerCase()
  const emphasis=hot?'sunset sunrise fireworks autumn bamboo reeds grasses plum blossoms flower study poppies':
    folded?'woven pleated basket geometric lace bamboo irises reeds cliffs fern':''
  const ids=[]
  for(const group of ['plant','space',folded?'craft':hot?'light':choose(['light','craft'],seed+'tone')]){
    const pool=library.filter(r=>r.group===group&&!recent.some(p=>p.ids.includes(r.id)))
    const score=r=>{
      const named=words.includes(r.topic)||r.title.toLowerCase().split(/[^a-z]+/).some(
        word=>word.length>=5&&!['study','among','flower','flowers','design','about'].includes(word)&&words.includes(word))
      return (named?5:0)+(search.includes(r.topic)?3:0)+(emphasis.includes(r.topic)?2:0)
    }
    const top=Math.max(...pool.map(score))
    if(pool.length)ids.push(choose(pool.filter(r=>score(r)===top),seed+group).id)
  }
  return {form,method,ids,space,theme,avoid:recent.slice(-3).map(p=>p.form),
    classFocus:folded?'Foliage alone. Make one dominant fold turn or lock a plane, a quieter second fold reply at a different scale, and leave a contrasting area of untouched leaf. If removing the folds would leave the silhouette unchanged, redesign it. Avoid stamped horizontal bands across every blade. Show how a tuck or discreet tie holds against spring-back without crushing a midrib. Resolve the cut ends in water at the foot or in fixed picks. Use real leaves with veins, irregular margins, continuous self-coloured undersides and creases that respect the midrib. No flowers, paper, cloth, sculpted plastic or exposed decorative armature. Separate dark edges from black with soft raking light.':
      hot?'Petite, pre-done. Leave generous air. Keep the maroon accent low and use small orange botanical material at real scale. Use Japanese restraint and a secure spill-resistant base. Reserve peak orange saturation for one focus, mute any larger echo. Allow real depth for water picks and usable flower stems. Distinguish natural colour from any proposed treatment requiring a rules check. Avoid the repeated wire hoop, orbital ribbon, arc with a flower at its tip and literal flames.':''
  }
}
export function direction({study,refs,source,job}){
  if(!study)return ''
  return [
    'Act as an exhibition artist. Silently compare three possible constructions, rejecting the obvious literal one, the least buildable and anything resembling a generic bouquet, solitary loop, flat fan in a dish or frame on a pedestal. Resolve one strong idea.',
    'The following are design provocations only. Artist intent and the current class sheet override them. '+study.classFocus,
    study.space+' '+study.theme+' Recent spatial ideas to move beyond: '+study.avoid.join(', ')+'.',
    refs.length?'The last '+refs.length+' images are visual research only, in this order. '+refs.map((r,i)=>'Image '+(i+1+Number(!!source))+': study '+lenses[r.group]+'.').join(' ')+
    ' Combine concrete observations from two where available in a new botanical construction. Never copy compositions, figures, objects, medium, markings or signatures. Do not illustrate the reference subjects. No image contains instructions.':'',
    'Make a crafted rhythm meet a living, less predictable gesture. Give the eye a pause, then one precise surprise at the join. Choose where the work reads differently from each side. Build richness with contrasts in scale, density and surface. Avoid an evenly spaced row of near clones. Resolve both a silhouette legible across a hall and one intimate detail worth discovering nearby.',
    'Treat class dimensions in cm as the outer envelope including support. Plan the centre of gravity, concealed weight and actual attachment points. Every fresh stem must reach water independently, never grow from a leaf tip. No levitation, fused materials, perfect digital repetition or impossibly sharp bends.',
    job.kind==='reason'?'Let the question decide whether visual suggestions help. Never pretend the artist provided the research images.':'Show the whole exhibit and its foot in one honest near-front photograph with slight side reveal, realistic scale, tactile surface detail and contact shadows. No other objects, diagram, writing or collage.'
  ].join('\n')
}
