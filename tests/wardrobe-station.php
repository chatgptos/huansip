<?php
// Platform code reads only the named local source and disposable fixture directory.
if (PHP_SAPI !== 'cli' || $argc !== 3) exit(2);
function appPath($name) { return $GLOBALS['argv'][2].'/'.$name; }
require_once $argv[1].'/app/CommunityPublication.php';
require_once $argv[1].'/app/OutfitStages.php';
require_once $argv[1].'/app/LocalPetCare.php';
class ApiError extends Exception {}
final class LocalTrial {
    use LocalPetCare;
    public $s;
    public $profile;
    public $saved = 0;
    function __construct($level,$profile) {
        $this->profile=$profile;
        $this->s=(object)['id'=>'local','pet_type'=>'龙猫','current_outfit_key'=>'classic',
            'food_points'=>70,'badge_points'=>43,'fed_amount'=>10*$level,'level'=>$level,
            'owned_outfit_keys'=>$profile==='locked'?[]:['wizard']];
    }
    function classForStudent($id){return 'local';}
    function transaction($id,$f){return $f();}
    function student($id,$lock=false){return clone $this->s;}
    function snapshot($id){return (object)[];}
    function outfitCatalog($input,$type){
        $url=OutfitStages::path($type,'wizard',$this->s->level);
        return [(object)['outfit_key'=>'wizard','pack_key'=>'test','name'=>'星月魔法',
            'pack_enabled'=>$this->profile!=='closed',
            'pet_image_map'=>(object)[$type=>$this->profile==='unsupported'?null:$url]]];
    }
    function writeStudent($s){$this->s=$s;$this->saved++;}
}
$out=['urls'=>[],'status'=>[]];
foreach (range(1,10) as $level) {
    $out['urls'][]=OutfitStages::path('龙猫','wizard',$level);
    foreach (['owned','locked','closed','unsupported'] as $condition){
        $t=new LocalTrial($level,$condition);
        $prior=clone $t->s;
        try {
            $response=$t->changeStudentOutfit('local','wizard',false);
            if($t->saved!==1||$response['current_key']!=='wizard'||$t->s->current_outfit_image_url!==$out['urls'][$level-1])
                throw new RuntimeException("Outfit or installed image mismatch");
            $out['status'][$condition][]=true;
        } catch(ApiError $ex) {
            if($ex->getCode()!==422||$t->saved||$prior!=$t->s)throw $ex;
            $out['status'][$condition][]=false;
        }
        foreach(['pet_type','fed_amount','level','food_points','badge_points','owned_outfit_keys'] as $key)
            if($t->s->$key!==$prior->$key)throw new RuntimeException("Unexpected adoption change");
    }
}
// Compare the already reviewed source in memory, never apply or create a catalog.
require_once $argv[1].'/app/BridgeAssets.php';
$ref=json_decode(file_get_contents($argv[1].'/reference/chinchilla-fishing-catalog.json'),true,32,JSON_THROW_ON_ERROR);
$out['fishing']=BridgeAssets::validate($ref)['items'][0]['fishing'];
echo json_encode($out,JSON_THROW_ON_ERROR);
