import {ID} from './rules.mjs';

// Solid silhouette: the same lip, open neck and liquid cutout as the reagent
// flask, with a round body. Shared by catalogue and inventory badges.
export function alchemyRoleIcon(role){
 if(role==='product')return '<svg class="dc-alchemy-role-icon dc-round-flask" data-alchemy-icon="product" viewBox="0 0 448 512" focusable="false" aria-hidden="true"><path fill-rule="evenodd" d="M160 0h128a32 32 0 0 1 0 64v96C392 189 448 252 448 336c0 101-91 176-224 176S0 437 0 336c0-84 56-147 160-176V64a32 32 0 0 1 0-64ZM192 64h64v120c0 14 10 26 23 30 48 13 88 35 112 66H57c24-31 64-53 112-66 13-4 23-16 23-30Z"/></svg>';
 const glyph={alchemy:'fa-mortar-pestle',reagent:'fa-flask',base:'fa-droplet'}[role];
 return glyph?`<i class="fa-solid ${glyph} dc-alchemy-role-icon" data-alchemy-icon="${role}" aria-hidden="true"></i>`:'';
}

export function alchemyIconCategory(material){
 const m=material??{},name=String(m.name??'').toLocaleLowerCase('ru'),kind=m.kind;
 if(['gem-powder','powder'].includes(kind)||/пыл[ьиь]|порош|порох|powder|dust/.test(name))return 'powder';
 if(['fluid','prepared_oil','potion','ooze'].includes(kind)||/жидк|раствор|кислот|чернил|дух[иов]|кров|сл[её]з|(?:^|[^а-яёa-z])сок(?=$|[^а-яёa-z])|слизь|oil|liquid/.test(name))return 'liquid';
 if(m.animal_origin||['biological','compound_biological','elemental'].includes(kind)||/рог единорога|кости дракона|глазное яблоко/.test(name))return 'creature';
 if(['plant','fungal','wood'].includes(kind)||/клубень|костегриб|ночесвет|олeандр|олеандр/.test(name))return 'plant';
 if(kind==='metal'||kind==='mechanical')return 'metal';
 if(['gem','mineral'].includes(kind)||kind==='base-material'&&/стекл|угол[ья]|угля|мрамор|мел(?: |$)|пес[ко]|кам[ен]|кристалл/.test(name))return 'mineral';
 return 'material';
}
export const alchemyMaterialImage=material=>`modules/${ID}/assets/alchemy/${alchemyIconCategory(material)}.svg`;
