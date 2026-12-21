import {esc} from './rules.mjs';

export const clippedLabel=(name,classes='')=>`<span class="dc-clipped-label ${esc(classes)}" title="${esc(name)}"><span class="dc-name-clip">${esc(name)}</span></span>`;
export function fitClippedLabels(root){
 // Read all widths before changing classes to avoid alternating layout reads
 // and writes in long catalogues.
 const rows=[...root?.querySelectorAll?.('.dc-clipped-label')??[]].map(label=>{const text=label.querySelector('.dc-name-clip');return [label,!!text&&text.scrollWidth>text.clientWidth+1];});
 for(const [label,truncated]of rows)label.classList.toggle('is-truncated',truncated);
}
