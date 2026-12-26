#include <jni.h>
#include <cstring>
#include <string>
#include <vector>
#include "node.h"

extern "C" JNIEXPORT jint JNICALL
Java_com_indelibleid_nfs_NodeService_startNode(JNIEnv *env, jobject, jobjectArray args) {
    std::string buf;  // libuv argv icin bitisik bellek ister
    std::vector<size_t> offsets;
    for (int i = 0; i < env->GetArrayLength(args); i++) {
        auto s = (jstring) env->GetObjectArrayElement(args, i);
        const char *c = env->GetStringUTFChars(s, nullptr);
        offsets.push_back(buf.size());
        buf.append(c, strlen(c) + 1);
        env->ReleaseStringUTFChars(s, c);
    }
    std::vector<char *> argv;
    for (auto o : offsets) argv.push_back(&buf[o]);
    return node::Start((int) argv.size(), argv.data());
}
