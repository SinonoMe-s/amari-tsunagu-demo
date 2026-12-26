const regions = {
  '36201': {prefecture:'徳島県',city:'徳島市'},
  '36202': {prefecture:'徳島県',city:'鳴門市'},
};
const farms = {
  river:{name:'川辺れんこん農園',bio:'徳島の水田でレンコンを育てています。'},
  shop:{name:'まちの青果店',bio:'徳島市の架空の青果店です。'},
  hill:{name:'里山米穀',bio:'地域の田んぼで米を育てています。'},
  me:{name:'みどり農園',bio:'デモで操作する提供者アカウントです。'},
};
const pictures = {'レンコン':'lotus','米':'rice','にんじん':'carrot','キャベツ':'cabbage'};
const aliases = {'レンコン':'れんこん 蓮根','米':'お米 こめ','にんじん':'ニンジン 人参','キャベツ':'きゃべつ'};
const day = 86400000;
const dateAt = ms => new Date(ms + 9 * 3600000).toISOString().slice(0,10);
const today = () => dateAt(Date.now());
const defaults = [
  ['レンコン','備中',4,'river','36201',1,'節の長さが不ぞろいです。','冷蔵で保管中'],
  ['米','コシヒカリ',12,'hill','36201',16,'収穫分から余った玄米です。','冷暗所で保管中'],
  ['にんじん','向陽二号',3,'river','36201',2,'形が曲がったものがあります。','冷蔵で保管中'],
  ['米','あきたこまち',8,'hill','36201',20,'使い切れなかった分です。','冷暗所で保管中'],
  ['キャベツ','',6,'me','36201',5,'大きさが不ぞろいです。','冷蔵で保管中'],
  ['レンコン','備中',5,'river','36202',4,'小ぶりです。','冷蔵で保管中'],
].map(([crop,variety,kg,farm,region,days,condition,storage], i) => ({
  id:'demo-'+i,crop,variety,kg,farm,region,condition,storage,deadline:dateAt(Date.now()+days*day),created:-i,terms:{price:i===0?0:220,methods:['pickup'],fee:null},
}));
defaults.push({...defaults[0],id:'demo-shop',farm:'shop',kg:2,created:-6,terms:{price:180,methods:['pickup','shipping'],fee:null}});

if (typeof module !== 'undefined') module.exports={defaults,farms,regions,pictures,today};
