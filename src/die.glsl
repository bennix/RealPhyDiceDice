#version 300 es
precision highp float;

in vec2 point;
out vec4 color;
uniform mat3 axes;
uniform vec3 center, eye;
uniform float radius, pixel;
uniform bool shadow;
uniform int count;
uniform vec3 positions[12];

// The chip cut out of a pip is a circular bowl with a shallow, bevelled lip.
vec3 enamel(vec3 p, vec3 n, vec3 viewDir) {
    vec3 a = abs(n);
    vec2 uv;
    vec3 tx, ty;
    int side;
    if (a.y > max(a.x,a.z)) {
        side = n.y > 0. ? 1 : 6;
        uv=p.xz; tx=axes[0]; ty=axes[2];
    } else if (a.x > a.z) {
        side = n.x > 0. ? 3 : 4;
        uv=p.zy; tx=axes[2]; ty=axes[1];
    } else {
        side = n.z > 0. ? 2 : 5;
        uv=p.xy; tx=axes[0]; ty=axes[1];
    }
    vec2 d=uv;
    vec2 corner=sign(uv + 0.00001)*0.246;
    if (side==2 || side==3) {
        vec2 diag = vec2(1., -1.) * 0.216 * sign(uv.x-uv.y+0.00001);
        if (side==2 || dot(uv-diag,uv-diag)<dot(uv,uv)) d=uv-diag;
    }
    if (side>=4) {
        if (side==6 && abs(uv.y)<0.123) corner.y=0.;
        if (side!=5 || dot(uv-corner,uv-corner)<dot(uv,uv)) d=uv-corner;
    }
    float r = side==1 ? 0.14 : (side==4 ? 0.089 : 0.081);
    float l = length(d)/r;
    float aa = min(0.22, pixel/r / max(0.3,abs(dot(axes*n,viewDir))));
    float faceMask = smoothstep(0.965,0.998,max(a.x,max(a.y,a.z)));
    vec3 N = normalize(axes*n);
    vec3 L = normalize(vec3(-0.62,0.94,0.32));
    vec3 H = normalize(L+viewDir);
    vec3 P = center + axes*p;
    float height = max(0.,P.y);
    float occ = 1.;
    for (int i=0; i<count; ++i) {
        vec3 delta = positions[i]-P;
        float dist = length(delta);
        float facing = max(0.,dot(N,delta)/dist);
        occ *= 1. - 0.45*facing*(1.-smoothstep(0.48,1.22,dist));
    }
    // Ivory, indirect green light near the baize, and a softbox on the left.
    float diffuse = clamp(0.32+0.68*dot(N,L),0.,1.);
    vec3 base = vec3(0.644,0.596,0.52) + vec3(.352,.369,.405)*diffuse;
    base += vec3(.036,.046,.058)*max(0.,N.z);
    base += 0.023*N.y;
    base *= 1.-0.19*exp(-height*4.);
    base += vec3(-.044,.028,.019)*exp(-height*2.);
    base += vec3(.087,.095,.102)*pow(max(0.,dot(N,H)),33.);
    base += vec3(.043,.061,.069)*pow(1.-max(0.,dot(N,viewDir)),4.);
    base -= 0.8*max(vec3(0.),base-.997);
    base *= occ;
    if (l>1.34 || faceMask<0.01) return base;
    vec3 rim = (tx*d.x+ty*d.y)/(r*max(l,0.01));
    float edge = dot(rim,L);
    vec3 ink = (side==1 || side==4) ? vec3(.855,.135,.095) : vec3(.105,.123,.13);
    ink *= 0.88 + 0.22*diffuse - 0.4*edge*l;
    ink += 0.17*pow(max(0.,dot(normalize(N-rim*l),H)),12.);
    ink *= (0.65 + .35*(1.-smoothstep(.57,1.,l))) * occ;
    base += (edge*.20-.04)*(1.-smoothstep(.02,.16+aa,abs(l-1.03)))*faceMask;
    return mix(base, ink, faceMask*(1.-smoothstep(.965-aa*.7,.965+aa*.7,l)));
}

void main() {
    vec3 up=vec3(0.,eye.z,-eye.y);
    if (shadow) {
        float h=max(0.,center.y-.5);
        vec2 g=vec2(point.x,-point.y/eye.y);
        vec2 axis=axes[0].xz;
        if (abs(axes[0].y)>.7) axis=axes[1].xz;
        axis=normalize(axis);
        mat2 rot=mat2(axis,vec2(-axis.y,axis.x));
        vec2 local=(g-vec2(.045,-.01))*rot;
        float nearDist=length(max(abs(local)-.36,0.))-.1;
        float contact=.69*exp(-max(0.,nearDist)*12.-h*3.);
        vec2 farLocal=(g-vec2(.26,-.105)*(1.+h))*rot;
        float blur=.23+.27*h;
        float farDist=length(max(abs(farLocal)-.31,0.))-.19;
        float penumbra=.49*(1.-smoothstep(-blur,blur,farDist))*exp(-h*.42);
        float ao=.28*exp(-dot(g,g)*1.28-h*.7);
        float alpha=1.-(1.-contact)*(1.-penumbra)*(1.-ao);
        color=vec4(vec3(.008,.046,.035)*alpha,alpha);
        gl_FragDepth=1.;
        return;
    }
    // Orthographic rays in body coordinates. Intersect the outer slab, then
    // trace just the rounded part of the same Minkowski sum as the collider.
    vec3 origin = (vec3(point.x,0.,0.)+up*point.y+eye)*axes;
    vec3 dir = -eye*axes;
    vec3 inv = 1./(dir+vec3(1.e-8));
    vec3 entry = -origin*inv - abs(inv)*.5;
    float t=max(entry.x,max(entry.y,entry.z));
    vec3 p, q;
    float distanceToBox;
    for(int i=0; i<16; i++) {
        p=origin+dir*t;
        q=p-clamp(p,vec3(radius-.5),vec3(.5-radius));
        distanceToBox=length(q)-radius;
        if (distanceToBox < .00024 || t>1.88) break;
        t+=distanceToBox;
    }
    if (t>1.88 || distanceToBox>.0018) discard;
    vec3 lit = enamel(p, normalize(q), eye);
    color=vec4(lit,1.);
    gl_FragDepth=.75-(dot(center,eye)+1.-t)/50.;
}
