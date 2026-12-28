<?php
// Test bridge only. The Class fixture refuses non-loopback, used databases,
// a configured checkout, or any existing storage. No HTTP listener.
if(PHP_SAPI!=='cli'||getenv('PET_OPERATOR_FIXTURE')!=='isolated'||!is_file('tests/pet-outfit-seed.php'))exit(2);
putenv('COMMUNITY_SKIN_SUBMISSIONS=1');
require getcwd().'/tests/pet-outfit-seed.php';
fwrite(STDOUT,encodeJson(['id'=>$id,'workspace'=>$accounts['owner']['id']])."\n");
while($line=fgets(STDIN)){
    [$who,$verb,$path,$args]=json_decode($line,true,32,JSON_THROW_ON_ERROR);
    $guest=$who==='ordinary'&&$verb==='GET'&&(
        $path==='/community-discovery/feed'||parse_url($path,PHP_URL_PATH)==='/pet-skins'||
        preg_match('~^/community-public/projects/[a-f0-9]{32}/image/(10|[1-9])(?:\?outfit=[a-z_]+)?$~D',$path)
    );
    $wish=$who==='ordinary'&&getenv('COMMUNITY_CREATOR_REQUESTS')==='1'&&in_array($verb,['GET','POST'],true)&&
        preg_match('~^(?:creators/[0-9a-f]{32}|wishes(?:/[0-9a-f]{32})?)$~D',parse_url($path,PHP_URL_PATH));
    $support=$who==='ordinary'&&getenv('COMMUNITY_CREATOR_REQUESTS')==='1'&&in_array($verb,['POST','DELETE'],true)&&
        preg_match('~^/community-support/[0-9a-f]{32}$~D',$path);
    $social=$who==='ordinary'&&getenv('COMMUNITY_CREATOR_SOCIAL')==='1'&&in_array($verb,['GET','POST'],true)&&
        preg_match('~^creator-social(?:/(?:work|mark|notes)/[0-9a-f]{32})?$~D',parse_url($path,PHP_URL_PATH));
    if(!$guest&&!$wish&&!$social&&!$support&&!in_array($who,['owner','admin'],true))exit(3);
    if($path==='done'){
        checkEquipped();
        ensure((int)$db->query('SELECT COUNT(*) FROM community_assets')->fetchColumn()===30,'unexpected asset count');
        ensure((int)$db->query('SELECT COUNT(*) FROM community_projects')->fetchColumn()===1,'unexpected new pet');
        fwrite(STDOUT,"{\"ok\":true}\n");
        break;
    }
    try {
        if($guest||$support){
            $GLOBALS['platform_workspace']=$accounts['ordinary'];
            session_id('fixture-ordinary');
            $_SESSION=['signed_in'=>true,'account_key'=>'owner','expires'=>time()+3600,'workspace_id'=>$accounts['ordinary']['id']];
            parse_str(parse_url($path,PHP_URL_QUERY)??'',$_GET);
            $response=$api->dispatch($verb,explode('?',$path)[0],new stdClass());
        }else $response=callPet($who,$verb,$path,$args??[]);
        if($response instanceof LocalImageResponse)$response=['image'=>base64_encode($response->bytes)];
        $result=['status'=>200,'data'=>$response];
    }catch(ApiError $error){
        $result=['status'=>$error->getCode(),'data'=>['message'=>$error->getMessage()]];
    }
    fwrite(STDOUT,encodeJson($result)."\n");fflush(STDOUT);
}
