import { apiPdfBytes } from './api';
export async function exportReport(path:string) {
 const bytes=await apiPdfBytes(path),url=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
 const a=document.createElement('a');a.href=url;a.download='acolira-acompanhamento.pdf';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
}
