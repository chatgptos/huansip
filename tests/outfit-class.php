<?php
// Test bridge only. The Class fixture refuses non-loopback, used databases,
// a configured checkout, or any existing storage. No HTTP listener.
if(PHP_SAPI!=='cli'||getenv('PET_OPERATOR_FIXTURE')!=='isolated'||!is_file('tests/pet-outfit-seed.php'))exit(2);
putenv('COMMUNITY_SKIN_SUBMISSIONS=1');
require getcwd().'/tests/pet-outfit-seed.php';
fwrite(STDOUT,encodeJson(['id'=>$id,'workspace'=>$accounts['owner']['id']])."\n");
while($line=fgets(STDIN)){
    [$who,$verb,$path,$args]=json_decode($line,true,32,JSON_THROW_ON_ERROR);
    if(!in_array($who,['owner','admin'],true))exit(3);
    if($path==='done'){
        checkEquipped();
        ensure((int)$db->query('SELECT COUNT(*) FROM community_assets')->fetchColumn()===30,'unexpected asset count');
        ensure((int)$db->query('SELECT COUNT(*) FROM community_projects')->fetchColumn()===1,'unexpected new pet');
        fwrite(STDOUT,"{\"ok\":true}\n");
        break;
    }
    try {
        $response=callPet($who,$verb,$path,$args??[]);
        if($response instanceof LocalImageResponse)$response=['image'=>base64_encode($response->bytes)];
        $result=['status'=>200,'data'=>$response];
    }catch(ApiError $error){
        $result=['status'=>$error->getCode(),'data'=>['message'=>$error->getMessage()]];
    }
    fwrite(STDOUT,encodeJson($result)."\n");fflush(STDOUT);
}
