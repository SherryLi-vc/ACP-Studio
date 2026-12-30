const paths={
 left:'m15 6-6 6 6 6', right:'m9 6 6 6-6 6',
 palette:'M12 3a9 9 0 1 0 0 18c1.9 0 2.3-1.5 1.5-2.7-1-1.7 0-3.3 2.1-3.3H18c2 0 3-1.7 3-3.5C21 6.7 16.7 3 12 3ZM7 11h.5M10 7.5h.5M15 8h.5M7.5 15h.5',
 plus:'M12 5v14M5 12h14', close:'m6 6 12 12M6 18 18 6', down:'m6 9 6 6 6-6',
 play:'M21.5 12a9.5 9.5 0 1 1-19 0 9.5 9.5 0 1 1 19 0ZM10 8.5l5.5 3.5-5.5 3.5z',
 book:'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5Q16 3 12 6v14',
 check:'m5 12 4 4L19 6', arrow:'M4 12h16m-6-6 6 6-6 6',
 expand:'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
 compact:'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5',
 import:'M12 3v12.5M7.5 11l4.5 4.5 4.5-4.5M4 12.5V18a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5.5',
 download:'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
 pause:'M8 5v14M16 5v14', pencil:'m4 16 12-12a2.8 2.8 0 0 1 4 4L8 20l-5 1ZM14 6l4 4',
 proof:'m12 3 8 3v5q0 6-8 10-8-4-8-10V6ZM8 12l3 3 5-6'
}
export function icon(key){
 return '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" stroke-width="1.7" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[key]+'"/></svg>'
}
for(const el of document.querySelectorAll('[data-icon]'))el.outerHTML=icon(el.dataset.icon)
