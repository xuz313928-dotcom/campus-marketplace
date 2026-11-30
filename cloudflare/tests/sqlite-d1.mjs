import {DatabaseSync} from 'node:sqlite';
export class SQLiteD1 {
 constructor(schema){this.db=new DatabaseSync(':memory:');this.db.exec(schema);this.queryCount=0;}
 prepare(sql){return new SQLiteStatement(this,sql,[]);}
 async batch(statements){this.db.exec('BEGIN IMMEDIATE');try{const out=statements.map(statement=>statement.execute());this.db.exec('COMMIT');return out;}catch(error){this.db.exec('ROLLBACK');throw error;}}
 exec(sql){this.db.exec(sql);}
 close(){this.db.close();}
}
class SQLiteStatement {
 constructor(owner,sql,values){this.owner=owner;this.sql=sql;this.values=values;}
 bind(...values){return new SQLiteStatement(this.owner,this.sql,values.map(v=>v instanceof ArrayBuffer?new Uint8Array(v):v));}
 execute(){this.owner.queryCount++;const stmt=this.owner.db.prepare(this.sql);const read= /^\s*(?:SELECT|WITH|PRAGMA)/i.test(this.sql)||/\bRETURNING\b/i.test(this.sql);if(read)return{success:true,results:stmt.all(...this.values).map(r=>({...r})),meta:{changes:0}};const result=stmt.run(...this.values);return{success:true,results:[],meta:{changes:Number(result.changes),last_row_id:Number(result.lastInsertRowid)}};}
 async first(column){const result=this.execute().results[0]||null;return column?result?.[column]??null:result;}
 async all(){return this.execute();}
 async run(){return this.execute();}
 async raw(){const result=this.execute();return result.results.map(r=>Object.values(r));}
}
