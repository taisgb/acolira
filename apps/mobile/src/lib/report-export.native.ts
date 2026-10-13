import { File, Paths } from 'expo-file-system';
import { isAvailableAsync, shareAsync } from 'expo-sharing';
import { apiPdfBytes } from './api';
import { uuidV7 } from './id';
export async function exportReport(path:string) {
 if(!await isAvailableAsync())throw new Error('O compartilhamento de arquivos não está disponível neste dispositivo.');
 const bytes=await apiPdfBytes(path),file=new File(Paths.cache,`acolira-${uuidV7()}.pdf`);
 try {file.create({overwrite:true});file.write(bytes);await shareAsync(file.uri,{mimeType:'application/pdf',UTI:'com.adobe.pdf',dialogTitle:'Relatório Acolira'});}
 finally {if(file.exists)file.delete();}
}
