"""Optional Windows OpenCL acceleration for the roster kernel, no CUDA toolkit required."""
import ctypes as c
from contextlib import contextmanager

KERNEL = b"""
__kernel void overlap(__global const int *train, __global const int *cases,
                      __global uchar *scores) {
    size_t i = get_global_id(0), j = get_global_id(1);
    uchar common = 0;
    for (int a=0; a<6; a++)
        for (int b=0; b<6; b++)
            common += train[i*6+a] == cases[j*6+b];
    scores[j*get_global_size(0)+i] = common;
}
"""


def overlap(train, cases, gpu=False):
    import numpy as np
    if not train or not cases:
        raise ValueError('Need nonempty training and validation blocks')
    ids = {key: i for i, key in enumerate(sorted(set().union(*train, *cases)))}
    def matrix(rows):
        return np.array([[ids[s] for s in sorted(row)] for row in rows], dtype=np.int32)
    a, b = matrix(train), matrix(cases)
    if a.shape[1] != 6 or b.shape[1] != 6:
        raise ValueError('Expected six species')
    result = np.zeros((len(b), len(a)), dtype=np.uint8)
    if not gpu:
        for i in range(6):
            for j in range(6):
                result += a[:, i] == b[:, j, None]
        return result, 'CPU'
    with gpu_kernel(KERNEL, b'overlap', (a,b,result)) as (device, run):
        run((len(a),len(b)))
        return result, device


@contextmanager
def gpu_kernel(source, entry, arrays):
    """Fixed buffers, last is output. The penultimate buffer can be updated."""
    if any(not a.flags.c_contiguous or not a.nbytes for a in arrays):
        raise ValueError('Need non-empty contiguous buffers')
    lib = c.WinDLL('OpenCL.dll')
    ptr, size, uint = c.c_void_p, c.c_size_t, c.c_uint
    def check(code):
        if code:
            raise RuntimeError(f'OpenCL error {code}')
    n = uint()
    check(lib.clGetPlatformIDs(0, None, c.byref(n)))
    platforms = (ptr*n.value)()
    check(lib.clGetPlatformIDs(n, platforms, None))
    device, name = ptr(), c.create_string_buffer(256)
    for platform in platforms:
        if lib.clGetDeviceIDs(ptr(platform), c.c_ulonglong(4), 1, c.byref(device), None):
            continue
        check(lib.clGetDeviceInfo(device, 0x102B, size(256), name, None))
        if b'NVIDIA' in name.value:
            break
    else:
        raise RuntimeError('NVIDIA OpenCL device unavailable')
    allocated = []
    def create(kind, *args):
        fn = getattr(lib, 'clCreate'+kind)
        fn.restype = ptr
        status = c.c_int()
        handle = ptr(fn(*args, c.byref(status)))
        check(status.value)
        allocated.append(('MemObject' if kind=='Buffer' else kind.split('With')[0], handle))
        return handle
    try:
        ctx = create('Context', None, 1, c.byref(device), None, None)
        q = create('CommandQueue', ctx, device, c.c_ulonglong(0))
        program = create('ProgramWithSource', ctx, 1, c.byref(c.c_char_p(source)), None)
        check(lib.clBuildProgram(program, 1, c.byref(device), None, None, None))
        kernel = create('Kernel', program, entry)
        buffers = []
        for i, array in enumerate(arrays):
            buf = create('Buffer', ctx, c.c_ulonglong(36 if i < len(arrays)-1 else 2),
                         size(array.nbytes), ptr(array.ctypes.data) if i < len(arrays)-1 else None)
            buffers.append(buf)
            check(lib.clSetKernelArg(kernel, i, size(c.sizeof(ptr)), c.byref(buf)))
        def run(shape, update=False):
            if update:
                weights = arrays[-2]
                check(lib.clEnqueueWriteBuffer(q, buffers[-2], 1, size(0), size(weights.nbytes),
                                               ptr(weights.ctypes.data), 0, None, None))
            dims = (size*len(shape))(*shape)
            check(lib.clEnqueueNDRangeKernel(q, kernel, len(shape), None, dims, None, 0, None, None))
            output = arrays[-1]
            check(lib.clEnqueueReadBuffer(q, buffers[-1], 1, size(0), size(output.nbytes),
                                          ptr(output.ctypes.data), 0, None, None))
        yield name.value.decode(), run
    finally:
        for kind, handle in reversed(allocated):
            getattr(lib, 'clRelease'+kind)(handle)
