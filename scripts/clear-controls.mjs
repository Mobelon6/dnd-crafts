import {esc} from './rules.mjs';
export function clearControls(app,key,action,label='Очистить список',extra=''){
 return `<span class="dc-clear-tools"><label class="dc-check"><input type="checkbox" data-clear-all="${key}" ${app.clearAll?.[key]?'checked':''} ${app.busy?'disabled':''}>Очистить всё</label><button type="button" data-cook="${action}" class="dc-icon-reset" title="${esc(label)}" aria-label="${esc(label)}" ${extra} ${app.busy?'disabled':''}>↺</button></span>`;
}
