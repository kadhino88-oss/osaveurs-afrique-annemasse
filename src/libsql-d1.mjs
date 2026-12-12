export function adaptLibsql(client){
 return {prepare(sql){return {bind(...values){
  if(values.some(x=>x===undefined))throw Error('Paramètre SQLite absent');
  const statement={sql,args:values};
  return {statement,
   async all(){const output=await client.execute(statement);return {results:output.rows};},
   async run(){return client.execute(statement);}
  };
 }}},async batch(items){
  const out=await client.batch(items.map(x=>x.statement),'write');
  return out.map(x=>({results:x.rows}));
 }};
}
